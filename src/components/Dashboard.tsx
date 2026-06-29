import React, { useState, useEffect } from 'react';
import { collection, query, onSnapshot, orderBy, doc, getDoc } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { Incident } from '../types';
import { MapPin, Clock, ThumbsUp, ThumbsDown, ChevronRight } from 'lucide-react';
import { cn } from '../lib/utils';
import LocationPicker from './LocationPicker';
import ImageWithFallback from './ImageWithFallback';
import { applyVoteWithTrigger, updateIncidentStatusWithTrigger } from '../lib/triggers';

function LocationSearch({ 
  location, 
  onClick 
}: { 
  location: {lat: number, lng: number, name: string, state?: string} | null,
  onClick: () => void 
}) {
  return (
    <button 
      onClick={onClick}
      className="flex items-center gap-2 hover:bg-gray-100 p-1.5 -ml-1.5 rounded-lg transition-colors text-left max-w-[200px]"
    >
      <div className="bg-blue-100 p-1.5 rounded-full flex-shrink-0">
        <MapPin className="w-4 h-4 text-blue-600" />
      </div>
      <span className="text-sm font-bold truncate flex-1">
        {location ? location.name : 'Finding location...'}
      </span>
      <ChevronRight className="w-4 h-4 text-gray-400 flex-shrink-0" />
    </button>
  );
}

export default function Dashboard({ 
  onAudit, 
  globalLocation, 
  setGlobalLocation 
}: { 
  onAudit: (id: string) => void,
  globalLocation: {lat: number, lng: number, name: string, state?: string} | null,
  setGlobalLocation: (loc: {lat: number, lng: number, name: string, state?: string} | null) => void
}) {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [userScore, setUserScore] = useState(0);
  const [userRating, setUserRating] = useState(1); // Default voting power
  const [searchRadiusKm] = useState(5);
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'All' | 'Active' | 'Resolved' | 'Disputed'>('All');
  const apiKey = (import.meta as any).env.VITE_GOOGLE_MAPS_API_KEY;
  const currentUserId = auth.currentUser?.uid;

  const getDistance = (lat1: number, lon1: number, lat2: number, lon2: number) => {
    const R = 6371; // Radius of the earth in km
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
              Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c; // Distance in km
  };

  useEffect(() => {
    if (currentUserId) {
      getDoc(doc(db, 'users', currentUserId)).then(docSnap => {
        if (docSnap.exists() && docSnap.data().hero_score !== undefined) {
          const score = docSnap.data().hero_score;
          setUserScore(score);
          setUserRating(Math.max(1, Math.floor(score / 100)));
        }
      });
    }

    const q = query(collection(db, 'incidents'), orderBy('created_at', 'desc'));
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      let data: Incident[] = [];
      snapshot.forEach((doc) => {
        data.push({ incident_id: doc.id, ...doc.data() } as Incident);
      });
      if (globalLocation) {
        data = data.filter(i => {
          if (typeof i.latitude !== 'number' || typeof i.longitude !== 'number') return false;
          const dist = getDistance(globalLocation.lat, globalLocation.lng, i.latitude, i.longitude);
          return dist <= searchRadiusKm;
        });
      }
      setIncidents(data);
    });
    return unsubscribe;
  }, [currentUserId, globalLocation, searchRadiusKm]);

  const handleVote = async (incident: Incident, voteType: 'up' | 'down') => {
    if (!currentUserId || !incident.incident_id) return;
    
    try {
      const isUpvoted = incident.upvoted_by?.includes(currentUserId);
      const isDownvoted = incident.downvoted_by?.includes(currentUserId);
      
      let finalVote: 'UPVOTE' | 'DOWNVOTE' | null = null;
      if (voteType === 'up') {
        finalVote = isUpvoted ? null : 'UPVOTE';
      } else {
        finalVote = isDownvoted ? null : 'DOWNVOTE';
      }
      
      await applyVoteWithTrigger(incident.incident_id, currentUserId, finalVote);
    } catch (e) {
      console.error("Voting failed: ", e);
    }
  };

  const handleReopen = async (incidentId: string) => {
    try {
      await updateIncidentStatusWithTrigger(incidentId, 'Reported', currentUserId || 'system', {
        resolved_at: null,
        closed_at: null,
        media_url_resolved: null
      });
    } catch (error) {
      console.error("Error reopening incident:", error);
    }
  };

  const totalIssues = incidents.length;
  const resolvedIssues = incidents.filter(i => i.current_status === 'Closed').length;
  const activeIssues = incidents.filter(i => !['Closed', 'Disputed'].includes(i.current_status)).length;
  const ahi = totalIssues > 0 ? Math.round((resolvedIssues / totalIssues) * 100) : 0;

  const filteredIncidents = incidents.filter(i => {
    if (statusFilter === 'Active') return !['Closed', 'Disputed', 'Resolved', 'Marked_Resolved'].includes(i.current_status);
    if (statusFilter === 'Resolved') return ['Closed', 'Resolved', 'Marked_Resolved'].includes(i.current_status);
    if (statusFilter === 'Disputed') return i.current_status === 'Disputed';
    return true;
  });

  return (
    <div className="flex flex-col h-full overflow-y-auto pb-24">
      {/* Header */}
      <div className="px-4 pt-4 pb-2 flex justify-between items-center">
        <div>
          <LocationSearch location={globalLocation} onClick={() => setShowLocationPicker(true)} />
        </div>
        <div className="bg-blue-50 text-blue-700 px-3 py-1 rounded-full text-xs font-bold">
          ⭐ {userScore} Reputation
        </div>
      </div>

      {showLocationPicker && (
        <LocationPicker 
          onClose={() => setShowLocationPicker(false)}
          onSelect={setGlobalLocation}
          initialLocation={globalLocation}
        />
      )}

      {/* Core Metrics */}
      <div className="px-4 py-4">
        <h2 className="text-lg font-bold mb-0.5">Area Health Index</h2>
        <p className="text-[10px] text-gray-500 mb-5">Localized neighborhood wellness</p>
        
        <div className="flex gap-5 mb-6 items-center">
          <div className="w-[100px] h-[100px] relative">
            <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
              <path
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                fill="none"
                stroke="#eee"
                strokeWidth="2.5"
              />
              <path
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                fill="none"
                stroke="#0F9D58"
                strokeWidth="2.5"
                strokeDasharray={`${ahi}, 100`}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-xl font-bold">{ahi}%</span>
              <span className="text-[9px] text-green-600 font-bold">
                ▲ +3%
              </span>
            </div>
          </div>

          <div className="flex-1 grid grid-cols-2 gap-2 text-center">
            <div className="bg-white border border-gray-100 p-2 rounded-xl shadow-sm">
              <div className="text-base font-bold text-blue-600">{totalIssues}</div>
              <div className="text-[9px] uppercase tracking-wider font-bold text-gray-400">Reported</div>
            </div>
            <div className="bg-white border border-gray-100 p-2 rounded-xl shadow-sm">
              <div className="text-base font-bold text-green-600">{resolvedIssues}</div>
              <div className="text-[9px] uppercase tracking-wider font-bold text-gray-400">Resolved</div>
            </div>
          </div>
        </div>
      </div>

      {/* Leaderboard Accordion */}
      <div className="mb-6 px-4">
        <div className="flex justify-between items-end mb-3">
          <h3 className="text-sm font-bold uppercase tracking-wide">Dept. Performance</h3>
          <span className="text-[10px] text-gray-400">Sorted by RTT</span>
        </div>
        <div className="space-y-2">
          {(() => {
            const depts: Record<string, { total: number, resolved: number }> = {};
            incidents.forEach(i => {
              const dept = i.assigned_department || 'Unknown';
              if (!depts[dept]) depts[dept] = { total: 0, resolved: 0 };
              depts[dept].total++;
              if (i.current_status === 'Closed') {
                depts[dept].resolved++;
              }
            });
            const deptStats = Object.keys(depts).map(d => ({
              name: d,
              perf: depts[d].total > 0 ? Math.round((depts[d].resolved / depts[d].total) * 100) : 0
            })).sort((a, b) => b.perf - a.perf);

            if (deptStats.length === 0) {
              return (
                <div className="flex items-center justify-between p-2 bg-gray-50 rounded border-l-4 border-gray-300">
                  <span className="text-xs font-semibold text-gray-500">No data</span>
                  <span className="text-xs font-bold text-gray-500">0%</span>
                </div>
              );
            }

            return deptStats.map((stat, i) => {
              let borderColor = 'border-red-500';
              if (stat.perf >= 80) borderColor = 'border-green-500';
              else if (stat.perf >= 50) borderColor = 'border-amber-400';
              
              return (
                <div key={i} className={`flex items-center justify-between p-2 bg-gray-50 rounded border-l-4 ${borderColor}`}>
                  <span className="text-xs font-semibold">{stat.name}</span>
                  <span className="text-xs font-bold">{stat.perf}%</span>
                </div>
              );
            });
          })()}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 bg-gray-50 rounded-t-2xl p-4 flex flex-col">
        <div className="flex justify-between items-center border-b pb-2 mb-4">
          <h3 className="text-sm font-bold uppercase tracking-wide">Local Incidents</h3>
          <select 
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="text-[10px] font-bold bg-white border border-gray-200 rounded px-2 py-1 outline-none"
          >
            <option value="All">All Status</option>
            <option value="Active">Active Only</option>
            <option value="Resolved">Resolved</option>
            <option value="Disputed">Disputed</option>
          </select>
        </div>
        <div className="flex-1 overflow-y-auto">
          <div className="space-y-3">
            {filteredIncidents.length === 0 ? (
              <p className="text-center text-gray-500 text-sm py-8">No matching issues found.</p>
            ) : (
              filteredIncidents.map((incident) => {
                const isOpen = !['Closed', 'Resolved', 'Marked_Resolved'].includes(incident.current_status);
                const isMarkedResolved = incident.current_status === 'Marked_Resolved';
                const isClosed = ['Closed', 'Resolved'].includes(incident.current_status);
                
                return (
                  <div key={incident.incident_id} className="flex bg-white p-3 rounded-lg shadow-sm border border-gray-100 hover:border-blue-200 transition-colors">
                    {/* Clickable Area for Details */}
                    <div 
                      className="flex gap-3 flex-1 min-w-0 cursor-pointer"
                      onClick={() => onAudit(incident.incident_id!)}
                    >
                      <div className="w-16 h-16 rounded-lg overflow-hidden flex-shrink-0">
                        <ImageWithFallback 
                          src={incident.media_url_initial} 
                          alt="Issue" 
                          fallbackText=""
                        />
                      </div>
                      <div className="flex-1 min-w-0 flex flex-col justify-center pr-2">
                        <div className="flex items-center gap-2 mb-1">
                          <h4 className="text-xs font-bold text-slate-800 truncate">{incident.category}</h4>
                          <span className={cn(
                            "text-[9px] uppercase font-bold tracking-wide px-1.5 py-0.5 rounded-sm whitespace-nowrap",
                            incident.current_status === 'Closed' ? "bg-emerald-100 text-emerald-700" :
                            incident.current_status === 'Marked_Resolved' ? "bg-blue-100 text-blue-700" :
                            incident.current_status === 'Rejected' ? "bg-red-100 text-red-700" :
                            incident.current_status === 'Appealed' ? "bg-indigo-100 text-indigo-700" :
                            "bg-amber-100 text-amber-700"
                          )}>
                            {incident.current_status.replace('_', ' ')}
                          </span>
                          <span className={cn(
                            "text-[9px] uppercase font-bold tracking-wide px-1.5 py-0.5 rounded-sm whitespace-nowrap border",
                            (incident.trustScore !== undefined ? incident.trustScore : 10) >= 85 ? "bg-emerald-50 text-emerald-700 border-emerald-100" :
                            (incident.trustScore !== undefined ? incident.trustScore : 10) <= 5 ? "bg-red-50 text-red-700 border-red-100" : "bg-blue-50 text-blue-700 border-blue-100"
                          )}>
                            TS: {incident.trustScore !== undefined ? incident.trustScore : 10}%
                          </span>
                        </div>
                        <p className="text-[10px] text-gray-500 line-clamp-1">{incident.description}</p>
                        <div className="text-[9px] text-gray-400 mt-1">
                          {incident.assigned_department} • {incident.state || 'Unknown State'}
                        </div>
                      </div>
                    </div>

                    {/* Action Buttons on the Right */}
                    <div className="flex items-center gap-1 pl-2 border-l border-gray-100 flex-shrink-0">
                      {isOpen && (
                        <div className="flex flex-col gap-1 mr-2">
                          <button 
                            onClick={(e) => { e.stopPropagation(); handleVote(incident, 'up'); }} 
                            className={cn("p-1.5 rounded-md transition-colors", incident.upvoted_by?.includes(currentUserId || '') ? "text-blue-600 bg-blue-50" : "text-gray-400 hover:bg-gray-100")}
                            title="Agree"
                          >
                            <ThumbsUp size={14} />
                          </button>
                          <button 
                            onClick={(e) => { e.stopPropagation(); handleVote(incident, 'down'); }} 
                            className={cn("p-1.5 rounded-md transition-colors", incident.downvoted_by?.includes(currentUserId || '') ? "text-red-600 bg-red-50" : "text-gray-400 hover:bg-gray-100")}
                            title="Disagree"
                          >
                            <ThumbsDown size={14} />
                          </button>
                        </div>
                      )}
                      
                      <div className="flex flex-col gap-1 justify-center">
                        {isMarkedResolved && (
                          <button 
                            onClick={(e) => { e.stopPropagation(); onAudit(incident.incident_id!); }}
                            className="text-[9px] text-blue-600 font-bold px-2 py-1.5 bg-blue-50 hover:bg-blue-100 rounded-md whitespace-nowrap"
                          >
                            Audit
                          </button>
                        )}
                        {(isClosed || isMarkedResolved) && (
                          <button 
                            onClick={(e) => { e.stopPropagation(); handleReopen(incident.incident_id!); }}
                            className="text-[9px] text-amber-600 font-bold px-2 py-1.5 bg-amber-50 hover:bg-amber-100 rounded-md whitespace-nowrap"
                          >
                            Reopen
                          </button>
                        )}
                        <button 
                          onClick={(e) => { e.stopPropagation(); onAudit(incident.incident_id!); }}
                          className="text-[9px] text-slate-600 font-bold px-2 py-1.5 bg-slate-50 hover:bg-slate-100 rounded-md whitespace-nowrap"
                        >
                          View
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
