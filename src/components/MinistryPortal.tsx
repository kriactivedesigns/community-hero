import React, { useState, useEffect, useRef } from 'react';
import { collection, query, onSnapshot, orderBy, doc, updateDoc, where } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { db, storage } from '../lib/firebase';
import { Incident } from '../types';
import { LayoutDashboard, CheckCircle2, AlertCircle, Clock, Loader2, Upload, Layout, ShieldCheck, User, LogOut, ChevronRight, Search, MapPin } from 'lucide-react';
import { cn } from '../lib/utils';

export default function MinistryPortal({ userState }: { userState?: string }) {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [selectedIncident, setSelectedIncident] = useState<Incident | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const [activeTab, setActiveTab] = useState<'Unresolved' | 'Resolved'>('Unresolved');
  const [filterDepartment, setFilterDepartment] = useState<string>('All');
  const [filterLocation, setFilterLocation] = useState<string>('');

  const departments = [
    "All",
    "Home & Vigilance",
    "Finance",
    "Local Self Government (LSGD)",
    "Health & Family Welfare",
    "General & Higher Education",
    "Industries & Commerce",
    "Revenue",
    "Food Civil Supplies & Consumer Affairs",
    "Public Works Department (PWD)",
    "Agriculture Development & Farmers Welfare",
    "Fisheries & Ports"
  ];

  useEffect(() => {
    const q = query(collection(db, 'incidents'), orderBy('created_at', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      let data: Incident[] = [];
      snapshot.forEach((d) => data.push({ incident_id: d.id, ...d.data() } as Incident));
      
      // Client-side filtering to guarantee state isolation
      if (userState) {
        data = data.filter(inc => inc.state === userState);
      } else {
        data = data.filter(inc => inc.state === 'Unknown');
      }
      
      setIncidents(data);
    });
    return unsubscribe;
  }, [userState]);

  const handleMarkResolved = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || !e.target.files[0] || !selectedIncident?.incident_id) return;
    const file = e.target.files[0];
    
    setUploading(true);
    setUploadError(null);
    try {
      const formData = new FormData();
      formData.append('image', file);
      
      const uploadResponse = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      });
      
      if (!uploadResponse.ok) {
        throw new Error("Upload failed on server.");
      }
      
      const uploadData = await uploadResponse.json();
      const downloadURL = uploadData.url;

      const incidentRef = doc(db, 'incidents', selectedIncident.incident_id);
      await updateDoc(incidentRef, {
        current_status: 'Marked_Resolved',
        media_url_resolved: downloadURL,
        resolved_at: Date.now()
      });
      setSelectedIncident(null);
    } catch (error: any) {
      console.error("Error marking resolved:", error);
      setUploadError(error.message || "Failed to upload proof. Please try again.");
    } finally {
      setUploading(false);
      // Reset input so the same file can be selected again
      if (e.target) {
        e.target.value = '';
      }
    }
  };

  const handleMarkResolvedNoProof = async () => {
    if (!selectedIncident?.incident_id) return;
    try {
      const incidentRef = doc(db, 'incidents', selectedIncident.incident_id);
      await updateDoc(incidentRef, {
        current_status: 'Marked_Resolved',
        resolved_at: Date.now()
      });
      setSelectedIncident(null);
    } catch (error) {
      console.error("Error marking resolved:", error);
    }
  };

  const handleReject = async () => {
    if (!selectedIncident?.incident_id) return;
    try {
      const incidentRef = doc(db, 'incidents', selectedIncident.incident_id);
      await updateDoc(incidentRef, {
        current_status: 'Disputed',
        resolved_at: Date.now()
      });
      setSelectedIncident(null);
    } catch (error) {
      console.error("Error rejecting:", error);
    }
  };

  const getDeptStats = (dept: string) => {
    const deptIncidents = incidents.filter(i => i.assigned_department === dept);
    if (deptIncidents.length === 0) return { health: 100, status: 'Stable', count: 0 };
    
    const resolved = deptIncidents.filter(i => ['Marked_Resolved', 'Resolved', 'Closed'].includes(i.current_status)).length;
    const health = Math.round((resolved / deptIncidents.length) * 100);
    
    let status = 'Stable';
    if (health < 40) status = 'Critical';
    else if (health < 70) status = 'Degraded';
    
    return { health, status, count: deptIncidents.length };
  };

  const filteredIncidents = incidents.filter(i => {
    const isResolved = ['Marked_Resolved', 'Resolved', 'Closed'].includes(i.current_status);
    const matchesTab = activeTab === 'Resolved' ? isResolved : !isResolved;
    const matchesDept = filterDepartment === 'All' || i.assigned_department === filterDepartment;
    const locationName = i.location?.name || i.geo_cluster_id || '';
    const matchesLoc = !filterLocation || locationName.toLowerCase().includes(filterLocation.toLowerCase());
    return matchesTab && matchesDept && matchesLoc;
  });

  return (
    <div className="flex h-screen overflow-hidden bg-white">
      {/* Sidebar - Optional, hidden on mobile */}
      <div className="w-16 bg-[#0F172A] flex flex-col items-center py-6 gap-6 hidden md:flex shrink-0">
        <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center text-white text-xs font-bold">CH</div>
        <div className="flex flex-col gap-6">
          <div className="w-10 h-10 rounded-lg flex items-center justify-center text-slate-400 bg-slate-800/50 cursor-pointer" title={`State: ${userState || 'Unknown'}`}><Layout className="w-5 h-5" /></div>
          <div className="w-10 h-10 rounded-lg flex items-center justify-center text-blue-400 bg-blue-500/10 border border-blue-500/20 cursor-pointer"><AlertCircle className="w-5 h-5" /></div>
          <div className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-800/50 cursor-pointer transition-colors"><ShieldCheck className="w-4 h-4" /></div>
          <div className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-800/50 cursor-pointer transition-colors"><User className="w-4 h-4" /></div>
        </div>
        <div className="mt-auto w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-800/50 cursor-pointer transition-colors"><LogOut className="w-4 h-4" /></div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        
        {/* Top Operational Header */}
        <header className="h-14 border-b border-gray-100 flex items-center justify-between px-6 bg-white shrink-0">
          <div>
            <h1 className="text-base font-bold text-slate-900 tracking-tight">Operational Control Center</h1>
            <p className="text-[9px] uppercase tracking-widest font-bold text-slate-400">
              Civic Infrastructure & Response Unit • {userState || 'Unknown State'}
            </p>
          </div>
          <div className="flex items-center gap-6">
            <div className="hidden lg:flex items-center gap-3">
              <div className="text-right">
                <div className="text-[9px] font-bold text-slate-400 uppercase">System Status</div>
                <div className="text-[10px] font-bold text-green-500 flex items-center gap-1.5 justify-end">
                  <span className="w-1 h-1 rounded-full bg-green-500 animate-pulse"></span> NOMINAL
                </div>
              </div>
            </div>
            <div className="h-8 w-8 rounded-full bg-slate-100 border border-slate-200"></div>
          </div>
        </header>

        {/* Department Health Overview - Scrollable Row */}
        <div className="bg-slate-50 border-b border-gray-200 py-4 px-6 overflow-x-auto no-scrollbar shrink-0">
          <div className="flex gap-4 min-w-max">
            {departments.filter(d => d !== 'All').map((dept) => {
              const { health, status } = getDeptStats(dept);
              return (
                <div key={dept} className="bg-white border border-gray-200 rounded-lg p-2.5 w-44 shadow-sm flex flex-col gap-1.5">
                  <div className="flex justify-between items-start">
                    <span className="text-[9px] font-bold text-slate-400 uppercase truncate w-28">{dept}</span>
                    <span className={cn(
                      "text-[9px] font-bold px-1.5 py-0.5 rounded",
                      status === 'Stable' ? "bg-green-50 text-green-600" : 
                      status === 'Degraded' ? "bg-amber-50 text-amber-600" : "bg-red-50 text-red-600"
                    )}>
                      {health}%
                    </span>
                  </div>
                  <div className="flex items-end justify-between">
                    <div className="text-sm font-bold text-slate-800 tracking-tight">{status}</div>
                    <div className="w-12 h-1 bg-gray-100 rounded-full overflow-hidden">
                      <div className={cn(
                        "h-full rounded-full transition-all duration-500",
                        status === 'Stable' ? "bg-blue-500" : 
                        status === 'Degraded' ? "bg-amber-500" : "bg-red-500"
                      )} style={{ width: `${health}%` }}></div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Workspace Area */}
        <div className="flex-1 flex overflow-hidden">
          
          {/* Issue Queue Column */}
          <div className={cn("w-full md:w-[420px] border-r border-gray-100 flex flex-col bg-slate-50/30", selectedIncident ? "hidden md:flex" : "flex")}>
            
            {/* Full-Width Navigation Tabs */}
            <div className="flex border-b border-gray-200 bg-white">
              <button 
                onClick={() => setActiveTab('Unresolved')}
                className={cn(
                  "flex-1 py-4 text-sm font-bold transition-all relative",
                  activeTab === 'Unresolved' ? "text-blue-600" : "text-slate-500 hover:text-slate-700 hover:bg-slate-50"
                )}
              >
                UNRESOLVED
                {activeTab === 'Unresolved' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600"></div>}
              </button>
              <button 
                onClick={() => setActiveTab('Resolved')}
                className={cn(
                  "flex-1 py-4 text-sm font-bold transition-all relative",
                  activeTab === 'Resolved' ? "text-blue-600" : "text-slate-500 hover:text-slate-700 hover:bg-slate-50"
                )}
              >
                RESOLVED
                {activeTab === 'Resolved' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600"></div>}
              </button>
            </div>

            {/* Sub-Filters Bar */}
            <div className="p-4 border-b border-gray-200 bg-white space-y-3">
              <div className="flex gap-2">
                <div className="flex-1 relative">
                  <select 
                    value={filterDepartment} 
                    onChange={(e) => setFilterDepartment(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 text-xs font-bold rounded-lg pl-3 pr-8 py-2.5 outline-none focus:ring-2 focus:ring-blue-500 appearance-none text-slate-700"
                  >
                    {departments.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                  <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                    <ChevronRight className="w-3 h-3 rotate-90" />
                  </div>
                </div>
              </div>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input 
                  type="text" 
                  placeholder="Filter by location name..." 
                  value={filterLocation}
                  onChange={(e) => setFilterLocation(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 text-xs rounded-lg pl-10 pr-3 py-2.5 outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            {/* List Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {filteredIncidents.map(incident => (
                <div 
                  key={incident.incident_id} 
                  onClick={() => setSelectedIncident(incident)}
                  className={cn(
                    "bg-white border rounded-xl p-4 cursor-pointer transition-all hover:shadow-md group",
                    selectedIncident?.incident_id === incident.incident_id ? "border-blue-500 ring-1 ring-blue-500" : "border-gray-200"
                  )}
                >
                  <div className="flex justify-between items-start mb-3">
                    <span className="bg-slate-100 text-slate-600 text-[10px] font-black uppercase px-2 py-1 rounded">
                      {incident.category}
                    </span>
                    <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1">
                      <Clock className="w-3 h-3" /> {new Date(incident.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 line-clamp-1 mb-1">{incident.location?.name || incident.geo_cluster_id || "Unknown Location"}</h3>
                  <div className="flex gap-3 mb-4">
                    <div className="flex-1">
                      <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">{incident.description}</p>
                    </div>
                    <div className="w-16 h-16 rounded-lg overflow-hidden bg-slate-100 shrink-0 border border-slate-200">
                      <img src={incident.media_url_initial} alt="Preview" className="w-full h-full object-cover" />
                    </div>
                  </div>
                  
                  <div className="flex items-center justify-between mt-auto">
                    <div className="text-[10px] font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded truncate max-w-[180px]">
                      {incident.assigned_department}
                    </div>
                    <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center group-hover:bg-blue-600 group-hover:text-white transition-colors">
                      <ChevronRight className="w-4 h-4" />
                    </div>
                  </div>
                </div>
              ))}
              {filteredIncidents.length === 0 && (
                <div className="text-center py-12 px-6">
                  <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-4">
                    <ShieldCheck className="w-8 h-8 text-slate-300" />
                  </div>
                  <h3 className="font-bold text-slate-800">Queue Clear</h3>
                  <p className="text-xs text-slate-400 mt-1">No incidents match current operational filters.</p>
                </div>
              )}
            </div>
          </div>

          {/* Details Pane */}
          <div className="flex-1 bg-white overflow-y-auto">
            {selectedIncident ? (
              <div className="p-8 lg:p-12 max-w-5xl mx-auto">
                <div className="flex items-start gap-4 mb-8">
                  <button 
                    onClick={() => setSelectedIncident(null)}
                    className="p-2 hover:bg-slate-100 rounded-full text-slate-400 transition-colors md:hidden mt-1"
                  >
                    <ChevronRight className="w-6 h-6 rotate-180" />
                  </button>
                  <div>
                    <div className="flex items-center gap-3 mb-2">
                      <span className="bg-blue-100 text-blue-700 text-xs font-black px-2 py-1 rounded uppercase tracking-wider">
                        INCIDENT #{selectedIncident.incident_id.slice(-6).toUpperCase()}
                      </span>
                      <span className="flex items-center gap-1.5 text-xs font-bold text-slate-400">
                        <MapPin className="w-4 h-4" /> 
                        {selectedIncident.latitude.toFixed(4)}, {selectedIncident.longitude.toFixed(4)}
                      </span>
                    </div>
                    <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                      {selectedIncident.location?.name || "Detailed Site View"}
                    </h2>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                  <div className="lg:col-span-2 space-y-8">
                    <div className="aspect-video rounded-2xl overflow-hidden bg-slate-100 border border-slate-200">
                      <img src={selectedIncident.media_url_initial} alt="Incident Visual" className="w-full h-full object-contain" />
                    </div>
                    
                    <div className="space-y-4">
                      <h4 className="text-sm font-black text-slate-400 uppercase tracking-widest">Operational Intelligence</h4>
                      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 leading-relaxed text-slate-700">
                        {selectedIncident.description}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-6">
                    <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
                      <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4">Allocation</h4>
                      <div className="space-y-4">
                        <div>
                          <div className="text-[10px] font-bold text-slate-400 uppercase mb-1">Assigned Department</div>
                          <select 
                            value={selectedIncident.assigned_department}
                            onChange={async (e) => {
                              const newDept = e.target.value;
                              setSelectedIncident({...selectedIncident, assigned_department: newDept});
                              try {
                                await updateDoc(doc(db, 'incidents', selectedIncident.incident_id), {
                                  assigned_department: newDept
                                });
                              } catch (err) {
                                console.error('Failed to update department', err);
                              }
                            }}
                            className="font-bold text-blue-600 bg-transparent outline-none cursor-pointer hover:bg-slate-50 p-1 -ml-1 rounded appearance-none w-full"
                          >
                            {departments.filter(d => d !== 'All').map(d => (
                              <option key={d} value={d} className="text-slate-800">{d}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <div className="text-[10px] font-bold text-slate-400 uppercase mb-1">Response Priority</div>
                          <div className="flex gap-1.5">
                            <span className="px-2 py-1 bg-red-100 text-red-700 text-[10px] font-black rounded">CRITICAL</span>
                            <span className="px-2 py-1 bg-blue-50 text-blue-600 text-[10px] font-black rounded">SLA-24H</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
                      <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4">Resolution Actions</h4>
                      {activeTab === 'Unresolved' ? (
                        <div className="space-y-3">
                          {uploadError && (
                            <div className="bg-red-50 text-red-700 p-3 rounded-lg border border-red-100 text-[10px] font-bold flex items-start gap-2">
                              <AlertCircle className="w-3 h-3 mt-0.5 shrink-0" />
                              {uploadError}
                            </div>
                          )}
                          <input type="file" accept="image/*" className="hidden" ref={fileInputRef} onChange={handleMarkResolved} />
                          <button 
                            disabled={uploading}
                            onClick={() => fileInputRef.current?.click()}
                            className="w-full bg-blue-600 hover:bg-blue-700 text-white py-3 rounded-xl font-bold text-sm flex justify-center items-center gap-2 transition-all shadow-lg shadow-blue-200"
                          >
                            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                            Submit Resolution Proof
                          </button>
                          <button onClick={handleReject} className="w-full py-3 bg-red-50 hover:bg-red-100 text-red-700 border border-red-100 rounded-xl font-bold text-sm transition-colors">
                            Reject & Close
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          <div className="flex items-center gap-2 text-green-600 font-bold text-sm">
                            <ShieldCheck className="w-4 h-4" /> Case Resolved
                          </div>
                          <div className="aspect-square rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
                            <img src={selectedIncident.media_url_resolved} alt="Resolution" className="w-full h-full object-cover" />
                          </div>
                          <div className="text-[10px] text-slate-400 font-bold uppercase">
                            Resolved on {new Date(selectedIncident.resolved_at!).toLocaleDateString()}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="h-full flex items-center justify-center p-12 text-center">
                <div className="max-w-md">
                  <div className="w-24 h-24 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-6">
                    <AlertCircle className="w-12 h-12 text-slate-200" />
                  </div>
                  <h2 className="text-2xl font-bold text-slate-900 mb-2">No Incident Selected</h2>
                  <p className="text-slate-500 leading-relaxed">
                    Select an operational ticket from the queue on the left to view detailed site visuals, departmental logs, and perform resolution actions.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
