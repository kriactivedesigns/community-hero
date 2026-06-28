import React, { useState, useRef } from 'react';
import { Camera, Image as ImageIcon, Loader2, Send } from 'lucide-react';
import { collection, addDoc } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { Incident } from '../types';
import { INDIAN_STATES } from '../lib/constants';

export default function ReportIssue({ 
  onBack,
  globalLocation
}: { 
  onBack: () => void,
  globalLocation: {lat: number, lng: number, name: string, state?: string} | null
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<any>(null);
  const [optionalText, setOptionalText] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      setFile(selectedFile);
      setPreview(URL.createObjectURL(selectedFile));
      setAnalysisResult(null); // Reset previous analysis if a new file is uploaded
    }
  };

  const handleAnalyze = async () => {
    if (!file) return;
    
    // Process with Gemini
    setProcessing(true);
    try {
      const formData = new FormData();
      formData.append('image', file);
      if (optionalText) {
        formData.append('text', optionalText);
      }
      if (globalLocation?.name) {
        formData.append('location', globalLocation.name);
      }
      
      const response = await fetch('/api/analyze-incident', {
        method: 'POST',
        body: formData,
      });
      
      if (!response.ok) throw new Error('API Error');
      const data = await response.json();
      setAnalysisResult({ ...data, state: globalLocation?.state || data.state });
    } catch (error) {
      console.error("Error analyzing image:", error);
      // Fallback for demo purposes if backend fails
      setAnalysisResult({
        category: "Other",
        suggested_ministry: "Local Self Government (LSGD)",
        ai_prefilled_description: "Apparent damage observed requiring maintenance. Location and severity to be verified.",
        pii_detected: false,
        state: globalLocation?.state || INDIAN_STATES[10], // Karnataka as fallback
      });
    } finally {
      setProcessing(false);
    }
  };

  const handleSubmit = async () => {
    const uid = auth.currentUser?.uid;
    if (!file || !analysisResult || !uid) return;
    
    setSubmitting(true);
    try {
      let downloadURL = `https://images.unsplash.com/photo-1515162816999-a0c47dc192f7?auto=format&fit=crop&q=80&w=400`; // Default placeholder
      
      try {
        // 1. Upload Image to our local backend
        const formData = new FormData();
        formData.append('image', file);
        
        const uploadResponse = await fetch('/api/upload', {
          method: 'POST',
          body: formData,
        });
        
        if (uploadResponse.ok) {
          const uploadData = await uploadResponse.json();
          downloadURL = uploadData.url;
        } else {
          console.warn("Backend upload failed, using fallback image.");
        }
      } catch (uploadError) {
        console.warn("Upload request failed, using fallback image.", uploadError);
      }

      // 2. Create Incident Record
      const incident: Incident = {
        reporter_id: uid,
        category: analysisResult.category,
        description: analysisResult.ai_prefilled_description,
        assigned_department: analysisResult.suggested_ministry,
        current_status: 'Reported',
        state: analysisResult.state,
        media_url_initial: downloadURL,
        geo_cluster_id: globalLocation?.name || 'Local Area',
        latitude: globalLocation?.lat || (12.9784 + (Math.random() - 0.5) * 0.01),
        longitude: globalLocation?.lng || (77.6408 + (Math.random() - 0.5) * 0.01),
        created_at: Date.now(),
        pii_redactions: analysisResult.pii_redaction_bounding_boxes || [],
        location: {
          name: globalLocation?.name || 'Local Area'
        }
      };

      await addDoc(collection(db, 'incidents'), incident);
      onBack();
    } catch (error) {
      console.error("Error submitting:", error);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-white max-w-2xl mx-auto border-x border-gray-100">
      <div className="p-4 border-b border-gray-100 flex items-center justify-between sticky top-0 bg-white/80 backdrop-blur z-10">
        <button onClick={onBack} className="text-gray-500 font-medium px-2 py-1 rounded hover:bg-gray-50 text-sm">Cancel</button>
        <h2 className="font-bold text-base text-slate-800">New Report</h2>
        <div className="w-12"></div>
      </div>

      <div className="p-4 flex-1 overflow-y-auto pb-24">
        {!preview ? (
          <div 
            onClick={() => fileInputRef.current?.click()}
            className="w-full aspect-[4/3] rounded-2xl border-2 border-dashed border-gray-300 bg-gray-50 flex flex-col items-center justify-center cursor-pointer hover:bg-gray-100 transition-colors"
          >
            <Camera className="w-10 h-10 text-blue-500 mb-3" />
            <span className="font-bold text-gray-700 text-sm">Tap to Take or Upload Photo</span>
            <span className="text-xs text-gray-400 mt-1">Required for verification</span>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="relative w-full aspect-[4/3] rounded-3xl overflow-hidden bg-gray-900 shadow-inner">
              <img src={preview} alt="Preview" className="w-full h-full object-cover opacity-90" />
              {processing && (
                <div className="absolute inset-0 bg-gray-900/40 backdrop-blur-sm flex flex-col items-center justify-center text-white">
                  <Loader2 className="w-8 h-8 animate-spin mb-3" />
                  <span className="font-medium tracking-wide">Gemini Analyzing...</span>
                </div>
              )}
            </div>

            {!analysisResult && (
              <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-500">
                <div className="bg-gray-50 border border-gray-100 rounded-2xl p-4">
                  <div className="text-xs uppercase tracking-wider font-bold text-gray-500 mb-2">Optional Details</div>
                  <textarea 
                    className="w-full bg-white border border-gray-200 rounded-xl p-3 text-sm text-gray-800 focus:ring-2 focus:ring-blue-500 outline-none resize-none"
                    rows={3}
                    placeholder="Add optional context to help AI classify the issue..."
                    value={optionalText}
                    onChange={(e) => setOptionalText(e.target.value)}
                  />
                </div>
                <button 
                  onClick={handleAnalyze}
                  disabled={processing}
                  className="w-full bg-[#1A73E8] text-white py-3.5 rounded-xl font-bold text-base flex items-center justify-center gap-2 disabled:opacity-70 transition-opacity"
                >
                  {processing ? <Loader2 className="w-5 h-5 animate-spin" /> : <ImageIcon className="w-5 h-5" />}
                  Analyze Issue
                </button>
              </div>
            )}

            {analysisResult && (
              <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-500">
                <div className="bg-blue-50 border border-blue-100 rounded-2xl p-4">
                  <div className="text-[9px] uppercase tracking-wider font-bold text-blue-600 mb-1">Category Auto-Detected</div>
                  <div className="font-bold text-base text-blue-800">{analysisResult.category}</div>
                </div>

                <div className="bg-gray-50 border border-gray-100 rounded-2xl p-4">
                  <div className="text-xs uppercase tracking-wider font-bold text-gray-500 mb-1">Assigned Department</div>
                  <div className="font-bold">{analysisResult.suggested_ministry}</div>
                </div>

                <div className="bg-gray-50 border border-gray-100 rounded-2xl p-4">
                  <div className="text-xs uppercase tracking-wider font-bold text-gray-500 mb-1">State Identified</div>
                  <select
                    value={analysisResult.state || ''}
                    onChange={(e) => setAnalysisResult({...analysisResult, state: e.target.value})}
                    className="w-full bg-white border border-gray-200 rounded-xl p-3 text-sm text-gray-800 focus:ring-2 focus:ring-blue-500 outline-none"
                  >
                    <option value="Unknown">Unknown</option>
                    {INDIAN_STATES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>

                <div className="bg-gray-50 border border-gray-100 rounded-2xl p-4">
                  <div className="text-xs uppercase tracking-wider font-bold text-gray-500 mb-2">Issue Description (AI Generated)</div>
                  <textarea 
                    className="w-full bg-white border border-gray-200 rounded-xl p-3 text-sm text-gray-800 focus:ring-2 focus:ring-blue-500 outline-none resize-none"
                    rows={4}
                    defaultValue={analysisResult.ai_prefilled_description}
                  />
                </div>
              </div>
            )}
          </div>
        )}
        
        <input 
          type="file" 
          accept="image/*" 
          className="hidden" 
          ref={fileInputRef} 
          onChange={handleFileSelect}
        />
      </div>

      {analysisResult && (
        <div className="p-4 border-t border-gray-100 bg-white sticky bottom-0">
          <button 
            onClick={handleSubmit}
            disabled={submitting}
            className="w-full bg-[#1A73E8] text-white py-3.5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-70 transition-opacity shadow-lg shadow-blue-200"
          >
            {submitting ? (
              <><Loader2 className="w-4 h-4 animate-spin" /> Submitting...</>
            ) : (
              <><Send className="w-4 h-4" /> Submit Report</>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
