import tempfile
from fastapi import FastAPI, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from langchain.prompts import PromptTemplate
from langchain.output_parsers import StructuredOutputParser, ResponseSchema
from langchain.chains import LLMChain
from langchain.text_splitter import RecursiveCharacterTextSplitter
from langchain_community.document_loaders import PyMuPDFLoader
from langchain_community.vectorstores import Chroma
from langchain_community.embeddings import OllamaEmbeddings
from langchain_groq import ChatGroq
import json
import os
from typing import List
from dotenv import load_dotenv

load_dotenv()
GROQ_API_KEY = os.getenv("GROQ_API_KEY")

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.post("/evaluate")
async def evaluate_resume(resumes: List[UploadFile], jd_file: UploadFile):
    try:
        # -------------------------
        # Save JD PDF temporarily
        # -------------------------
        with tempfile.NamedTemporaryFile(delete=False, suffix=".pdf") as temp_jd:
            temp_jd.write(await jd_file.read())
            temp_jd_path = temp_jd.name

        jd_loader = PyMuPDFLoader(temp_jd_path)
        jd_docs = jd_loader.load()
        jd_text = " ".join([doc.page_content for doc in jd_docs])

        # -------------------------
        # Parse JD using structured output
        # -------------------------
        response_schemas = [
            ResponseSchema(name="role_title", description="Job role title"),
            ResponseSchema(name="must_have", description="List of must-have skills", type="list"),
            ResponseSchema(name="good_to_have", description="List of good-to-have skills", type="list"),
            ResponseSchema(name="qualifications", description="List of qualifications", type="list"),
        ]
        parser = StructuredOutputParser.from_response_schemas(response_schemas)

        jd_prompt = PromptTemplate(
            template="Extract role title, must-have skills, good-to-have skills, and qualifications from this JD:\n\n{jd}\n\n{format_instructions}",
            input_variables=["jd"],
            partial_variables={"format_instructions": parser.get_format_instructions()},
        )

        llm = ChatGroq(model="llama-3.3-70b-versatile", temperature=0, api_key=GROQ_API_KEY)
        chain = LLMChain(llm=llm, prompt=jd_prompt, output_parser=parser)
        jd_parsed = chain.run(jd=jd_text)

        results = []

        # -------------------------
        # Loop through each resume
        # -------------------------
        for resume in resumes:
            with tempfile.NamedTemporaryFile(delete=False, suffix=".pdf") as temp_resume:
                temp_resume.write(await resume.read())
                temp_resume_path = temp_resume.name

            resume_loader = PyMuPDFLoader(temp_resume_path)
            resume_docs = resume_loader.load()

            # Split into chunks
            splitter = RecursiveCharacterTextSplitter(chunk_size=1000, chunk_overlap=100)
            resume_chunks = splitter.split_documents(resume_docs)

            # Embeddings + Vector DB
            embeddings = OllamaEmbeddings(model="nomic-embed-text:v1.5")
            vectorstore = Chroma.from_documents(resume_chunks, embeddings)

            # Relevance Analysis
            query = f"Check how relevant this resume is for: {jd_parsed['role_title']} with skills {jd_parsed['must_have'] + jd_parsed['good_to_have']}"
            retriever = vectorstore.as_retriever(search_type="similarity", search_kwargs={"k": 5})
            docs = retriever.get_relevant_documents(query)

            # LLM Scoring
            analysis_prompt = PromptTemplate(
                template="""
You are a resume evaluator.
Job Description Parsed: {jd}
Relevant Resume Sections: {resume}

Perform:
1. Hard Match (skills explicitly in resume).
2. Semantic Match (skills conceptually present).
3. Weighted scoring: Hard 50%, Semantic 40%, Qualifications 10%.
4. Give final Relevance Score (0–100), Verdict (High/Medium/Low).
5. List missing skills/projects/certifications.
6. Suggest improvements.

Return the result strictly as valid JSON with these keys:
- relevance_score (0–100)
- verdict (High / Medium / Low)
- missing_skills
- missing_projects
- missing_certifications
- suggestions
""",
                input_variables=["jd", "resume"],
            )

            analysis_chain = LLMChain(llm=llm, prompt=analysis_prompt)
            result = analysis_chain.run(jd=json.dumps(jd_parsed), resume=str(docs))

            # Clean JSON
            clean_result = result.strip()
            if clean_result.startswith("```json"):
                clean_result = clean_result[len("```json"):].strip()
            if clean_result.endswith("```"):
                clean_result = clean_result[:-3].strip()

            try:
                result_json = json.loads(clean_result)
            except json.JSONDecodeError:
                result_json = {"raw_output": result}

            results.append({
                "resume_name": resume.filename,
                **result_json
            })

        # -------------------------
        # Sort results by score (desc)
        # -------------------------
        results_sorted = sorted(results, key=lambda x: x.get("relevance_score", 0), reverse=True)

        return JSONResponse(content={"results": results_sorted})

    except Exception as e:
        return {"error": str(e)}
