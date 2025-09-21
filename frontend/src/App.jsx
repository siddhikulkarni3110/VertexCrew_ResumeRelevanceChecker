import { useState } from "react";
import axios from "axios";
import "./App.css";

function App() {
  const [resumeFiles, setResumeFiles] = useState([]);
  const [jdFile, setJdFile] = useState(null);
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [errors, setErrors] = useState({});

  // Helper functions
  const getScoreLevel = (score) => {
    if (score >= 80) return 'high';
    if (score >= 50) return 'medium';
    return 'low';
  };

  const getStrengths = (result) => {
    const strengths = [];
    if (!result.missing_skills || result.missing_skills.length === 0) {
      strengths.push('All required skills present');
    }
    if (!result.missing_projects || result.missing_projects.length === 0) {
      strengths.push('All required projects present');
    }
    if (!result.missing_certifications || result.missing_certifications.length === 0) {
      strengths.push('All required certifications present');
    }
    if (result.relevance_score >= 80) {
      strengths.push('Excellent overall match');
    } else if (result.relevance_score >= 60) {
      strengths.push('Good overall match');
    }
    return strengths.length > 0 ? strengths : ['Some relevant experience'];
  };

  const exportResults = (results) => {
    const csvContent = [
      ['Resume Name', 'Score', 'Verdict', 'Missing Skills', 'Missing Projects', 'Missing Certifications', 'Suggestions'],
      ...results.map(res => [
        res.resume_name,
        res.relevance_score,
        res.verdict,
        res.missing_skills?.join('; ') || 'None',
        res.missing_projects?.join('; ') || 'None',
        res.missing_certifications?.join('; ') || 'None',
        res.suggestions?.join('; ') || 'None'
      ])
    ].map(row => row.map(cell => `"${cell}"`).join(',')).join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'resume_evaluation_results.csv';
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const validateFile = (file) => {
    if (file.type !== 'application/pdf') {
      return 'Only PDF files are allowed';
    }
    if (file.size > 10 * 1024 * 1024) { // 10MB limit
      return 'File size must be less than 10MB';
    }
    return null;
  };

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e, fileType) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    
    const files = Array.from(e.dataTransfer.files);
    const validFiles = [];
    const fileErrors = [];

    files.forEach(file => {
      const error = validateFile(file);
      if (error) {
        fileErrors.push(`${file.name}: ${error}`);
      } else {
        validFiles.push(file);
      }
    });

    if (fileErrors.length > 0) {
      setErrors(prev => ({ ...prev, [fileType]: fileErrors }));
    } else {
      setErrors(prev => ({ ...prev, [fileType]: null }));
    }

    if (fileType === 'jd') {
      setJdFile(validFiles[0] || null);
    } else {
      setResumeFiles(prev => [...prev, ...validFiles]);
    }
  };

  const removeFile = (index, fileType) => {
    if (fileType === 'jd') {
      setJdFile(null);
    } else {
      setResumeFiles(prev => prev.filter((_, i) => i !== index));
    }
    setErrors(prev => ({ ...prev, [fileType]: null }));
  };

  const handleFileChange = (e, fileType) => {
    const files = Array.from(e.target.files);
    const validFiles = [];
    const fileErrors = [];

    files.forEach(file => {
      const error = validateFile(file);
      if (error) {
        fileErrors.push(`${file.name}: ${error}`);
      } else {
        validFiles.push(file);
      }
    });

    if (fileErrors.length > 0) {
      setErrors(prev => ({ ...prev, [fileType]: fileErrors }));
    } else {
      setErrors(prev => ({ ...prev, [fileType]: null }));
    }

    if (fileType === 'jd') {
      setJdFile(validFiles[0] || null);
    } else {
      setResumeFiles(validFiles);
    }
  };

  const handleEvaluate = async () => {
    if (!jdFile || resumeFiles.length === 0) {
      setErrors({ general: "Please upload a job description and at least one resume." });
      return;
    }

    const formData = new FormData();
    for (let file of resumeFiles) {
      formData.append("resumes", file);
    }
    formData.append("jd_file", jdFile);

    try {
      setLoading(true);
      setErrors({});
      const response = await axios.post("http://127.0.0.1:8000/evaluate", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setResults(response.data.results);
    } catch (error) {
      console.error(error);
      setErrors({ general: "Error evaluating resumes. Please try again." });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="app-container">
      <div className="main-card">
        <header className="app-header">
          <div className="header-content">
            <div className="title-section">
              <img src="/icon.png" alt="Resume Relevance Logo" className="app-logo" />
              <h1>Resume Relevance</h1>
            </div>
            <p className="app-subtitle">Smart AI-powered tool to match resumes with job descriptions and provide detailed insights</p>
          </div>
        </header>

        <div className="upload-section">
          <div className="file-upload-group">
            <span className="label-text">Upload Job Description (PDF)</span>
            <div 
              className={`file-upload-area ${dragActive ? 'drag-active' : ''} ${jdFile ? 'has-file' : ''}`}
              onDragEnter={handleDrag}
              onDragLeave={handleDrag}
              onDragOver={handleDrag}
              onDrop={(e) => handleDrop(e, 'jd')}
            >
              <input 
                type="file" 
                accept=".pdf" 
                onChange={(e) => handleFileChange(e, 'jd')}
                className="file-input"
                id="jd-upload"
                aria-describedby="jd-error"
                aria-label="Upload job description PDF file"
              />
              <label htmlFor="jd-upload" className="file-label">
                <div className="file-input-display">
                  {jdFile ? (
                    <div className="file-preview">
                      <span className="pdf-icon">📄</span>
                      <span className="file-name">{jdFile.name}</span>
                      <button 
                        type="button" 
                        className="remove-file" 
                        onClick={(e) => {
                          e.preventDefault();
                          removeFile(0, 'jd');
                        }}
                      >
                        ×
                      </button>
                    </div>
                  ) : (
                    <div className="upload-placeholder">
                      <span className="upload-icon">📁</span>
                      <span className="upload-text">
                        {dragActive ? "Drop files here" : "Choose JD file or drag & drop"}
                      </span>
                    </div>
                  )}
                </div>
              </label>
              {errors.jd && (
                <div className="error-message" id="jd-error" role="alert" aria-live="polite">
                  {errors.jd.map((error, i) => (
                    <div key={i}>{error}</div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="file-upload-group">
            <span className="label-text">Upload Resumes (PDFs)</span>
            <div 
              className={`file-upload-area ${dragActive ? 'drag-active' : ''} ${resumeFiles.length > 0 ? 'has-file' : ''}`}
              onDragEnter={handleDrag}
              onDragLeave={handleDrag}
              onDragOver={handleDrag}
              onDrop={(e) => handleDrop(e, 'resumes')}
            >
              <input
                type="file"
                accept=".pdf"
                multiple
                onChange={(e) => handleFileChange(e, 'resumes')}
                className="file-input"
                id="resume-upload"
                aria-describedby="resume-error"
                aria-label="Upload resume PDF files"
              />
              <label htmlFor="resume-upload" className="file-label">
                <div className="file-input-display">
                  {resumeFiles.length > 0 ? (
                    <div className="files-preview">
                      <div className="files-header">
                        <span>{resumeFiles.length} file(s) selected</span>
                      </div>
                      <div className="files-list">
                        {resumeFiles.map((file, index) => (
                          <div key={index} className="file-item">
                            <span className="pdf-icon">📄</span>
                            <span className="file-name">{file.name}</span>
                            <button 
                              type="button" 
                              className="remove-file" 
                              onClick={(e) => {
                                e.preventDefault();
                                removeFile(index, 'resumes');
                              }}
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="upload-placeholder">
                      <span className="upload-icon">📁</span>
                      <span className="upload-text">
                        {dragActive ? "Drop files here" : "Choose resume files or drag & drop"}
                      </span>
                    </div>
                  )}
                </div>
              </label>
              {errors.resumes && (
                <div className="error-message" id="resume-error" role="alert" aria-live="polite">
                  {errors.resumes.map((error, i) => (
                    <div key={i}>{error}</div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {errors.general && (
          <div className="error-message general-error" role="alert" aria-live="polite">
            {errors.general}
          </div>
        )}

        <button 
          onClick={handleEvaluate} 
          disabled={loading || !jdFile || resumeFiles.length === 0} 
          className="evaluate-button"
        >
          {loading ? (
            <>
              <span className="spinner"></span>
              Evaluating...
            </>
          ) : (
            "Evaluate All"
          )}
        </button>

        {results && (
          <div className="results-section">
            <div className="results-header">
              <h2>Evaluation Results</h2>
              <button 
                className="export-button"
                onClick={() => exportResults(results)}
                aria-label="Export results to CSV"
              >
                📊 Export CSV
              </button>
            </div>
            
            <div className="results-grid">
              {results.map((res, idx) => (
                <div key={idx} className="result-card" role="article" aria-label={`Result for ${res.resume_name}`}>
                  <div className="result-header">
                    <div className="resume-info">
                      <h3 className="resume-name">{res.resume_name}</h3>
                      <div className="rank-badge">#{idx + 1}</div>
                    </div>
                    <div className="score-container">
                      <div className="score-badge">
                        <span className="score-number">{res.relevance_score}</span>
                        <span className="score-label">Score</span>
                      </div>
                    </div>
                  </div>
                  
                  <div className="progress-section">
                    <div className="progress-bar-container">
                      <div 
                        className={`progress-bar progress-${getScoreLevel(res.relevance_score)}`}
                        style={{ width: `${res.relevance_score}%` }}
                        role="progressbar"
                        aria-valuenow={res.relevance_score}
                        aria-valuemin="0"
                        aria-valuemax="100"
                        aria-label={`Match score: ${res.relevance_score}%`}
                      ></div>
                    </div>
                    <div className={`verdict-badge verdict-${res.verdict?.toLowerCase()}`}>
                      {res.verdict} Match
                    </div>
                  </div>

                  <div className="result-details">
                    <div className="strengths-section">
                      <h4>✅ Strengths</h4>
                      <div className="strengths-list">
                        {getStrengths(res).map((strength, i) => (
                          <span key={i} className="strength-tag">{strength}</span>
                        ))}
                      </div>
                    </div>

                    <div className="detail-section">
                      <h4>🔧 Missing Skills</h4>
                      <div className="missing-items">
                        {res.missing_skills?.length > 0 ? (
                          res.missing_skills.map((skill, i) => (
                            <span key={i} className="missing-tag">{skill}</span>
                          ))
                        ) : (
                          <span className="no-missing">All required skills present</span>
                        )}
                      </div>
                    </div>
                    
                    <div className="detail-section">
                      <h4>💼 Missing Projects</h4>
                      <div className="missing-items">
                        {res.missing_projects?.length > 0 ? (
                          res.missing_projects.map((project, i) => (
                            <span key={i} className="missing-tag">{project}</span>
                          ))
                        ) : (
                          <span className="no-missing">All required projects present</span>
                        )}
                      </div>
                    </div>
                    
                    <div className="detail-section">
                      <h4>🏆 Missing Certifications</h4>
                      <div className="missing-items">
                        {res.missing_certifications?.length > 0 ? (
                          res.missing_certifications.map((cert, i) => (
                            <span key={i} className="missing-tag">{cert}</span>
                          ))
                        ) : (
                          <span className="no-missing">All required certifications present</span>
                        )}
                      </div>
                    </div>
                    
                    <div className="detail-section">
                      <h4>💡 Recommendations</h4>
                      <ul className="suggestions-list">
                        {res.suggestions?.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
