import { useState, useEffect } from 'react';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Incident } from '../types';
import { ThumbsUp, ThumbsDown, ArrowLeft, ShieldCheck, CheckCircle2, RotateCcw } from 'lucide-react';
import { cn } from '../lib/utils';
import ImageWithFallback from './ImageWithFallback';
import { applyVoteWithTrigger, updateIncidentStatusWithTrigger, adjustUserReputation } from '../lib/triggers';

export default function IncidentDetails({ incidentId, onBack, currentUserId }: { incidentId: string, onBack: () => void, currentUserId?: string }) {
  const [incident, setIncident] = useState<Incident | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const docRef = doc(db, 'incidents', incidentId);
    const unsubscribe = onSnapshot(docRef, (docSnap) => {
      if (docSnap.exists()) {
        setIncident({ incident_id: docSnap.id, ...docSnap.data() } as Incident);
      }
      setLoading(false);
    }, (error) => {
      console.error("Error listening to incident:", error);
      setLoading(false);
    });
    return () => unsubscribe();
  }, [incidentId]);

  const handleAuditVote = async (approve: boolean) => {
    if (!incident?.incident_id) return;
    try {
      await updateIncidentStatusWithTrigger(incident.incident_id, approve ? 'Closed' : 'Disputed', currentUserId || 'system', {
        closed_at: approve ? Date.now() : null
      });
      onBack();
    } catch (error) {
      console.error("Error voting:", error);
    }
  };

  const handleReopen = async () => {
    if (!incident?.incident_id) return;
    try {
      await updateIncidentStatusWithTrigger(incident.incident_id, 'Reported', currentUserId || 'system', {
        resolved_at: null,
        closed_at: null,
        media_url_resolved: null
      });
      onBack();
    } catch (error) {
      console.error("Error reopening incident:", error);
    }
  };

  const handleAppeal = async () => {
    if (!incident?.incident_id) return;
    try {
      await updateIncidentStatusWithTrigger(incident.incident_id, 'Appealed', currentUserId || 'system', {
        resolved_at: null,
        closed_at: null,
        media_url_resolved: null
      });

      // Restore reporter reputation by 50 since they appealed
      if (incident.reporter_id) {
        await adjustUserReputation(incident.reporter_id, 50, currentUserId || 'system');
      }

      onBack();
    } catch (error) {
      console.error("Error appealing:", error);
    }
  };

  const handleApproveRejection = async () => {
    if (!incident?.incident_id) return;
    try {
      await updateIncidentStatusWithTrigger(incident.incident_id, 'Closed', currentUserId || 'system', {
        closed_at: Date.now()
      });
      onBack();
    } catch (error) {
      console.error("Error approving rejection:", error);
    }
  };

  const handleVote = async (voteType: 'up' | 'down') => {
    if (!incident || !incident.incident_id || !currentUserId) return;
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
    } catch (error) {
      console.error("Error voting:", error);
    }
  };

  if (loading) return <div className="p-8 text-center text-gray-500">Loading details...</div>;
  if (!incident) return <div className="p-8 text-center text-red-500">Incident not found.</div>;

  const isMarkedResolved = incident.current_status === 'Marked_Resolved';
  const isClosed = ['Closed', 'Resolved'].includes(incident.current_status);
  const isRejected = incident.current_status === 'Rejected';
  const isAppealed = incident.current_status === 'Appealed';
  const isOpen = !isMarkedResolved && !isClosed && !isRejected && !isAppealed;
  const isReporter = currentUserId === incident.reporter_id;

  return (
    <div className="flex flex-col h-full bg-white max-w-3xl mx-auto border-x border-gray-100">
      <div className="p-4 border-b border-gray-100 flex items-center sticky top-0 bg-white z-10">
        <button onClick={onBack} className="p-2 -ml-2 rounded-full hover:bg-gray-100 text-gray-600 transition-colors">
          <ArrowLeft className="w-4 h-4" />
        </button>
        <h2 className="font-bold text-base ml-2 text-slate-800">Incident Details</h2>
        {isMarkedResolved && (
          <div className="ml-auto flex items-center text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2 py-1 rounded uppercase tracking-wider">
            <ShieldCheck className="w-3 h-3 mr-1" /> Verifier Mode
          </div>
        )}
      </div>

      <div className="p-4 flex-1 overflow-y-auto">
        <div className="mb-6">
          <div className="flex flex-wrap justify-between items-start gap-2">
            <div>
              <h3 className="text-lg font-bold text-slate-900">{incident.category}</h3>
              {isMarkedResolved && (
                <p className="text-[11px] text-gray-500 mt-1">Please verify if the authority's resolution proof matches reality.</p>
              )}
            </div>
            <div className="flex gap-1.5 items-center">
              <span className={cn(
                "px-2 py-1 text-[10px] font-black rounded uppercase tracking-wider",
                (incident.trustScore !== undefined ? incident.trustScore : 10) >= 85 ? "bg-emerald-50 text-emerald-700 border border-emerald-100" :
                (incident.trustScore !== undefined ? incident.trustScore : 10) <= 5 ? "bg-red-50 text-red-700 border border-red-100" : "bg-amber-50 text-amber-700 border border-amber-100"
              )}>
                Trust Score: {incident.trustScore !== undefined ? incident.trustScore : 10}%
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
          {/* Initial State */}
          <div className="space-y-2">
            <div className="text-xs uppercase font-bold text-gray-500 tracking-wider">Original Report</div>
            <div className="aspect-square rounded-2xl overflow-hidden bg-gray-100 border border-gray-200">
              <ImageWithFallback 
                src={incident.media_url_initial} 
                alt="Before" 
                fallbackText="Original photo not found"
              />
            </div>
          </div>
          
          {/* Resolved State */}
          {(isMarkedResolved || isClosed) && (
            <div className="space-y-2">
              <div className="text-xs uppercase font-bold text-blue-600 tracking-wider flex items-center">
                <CheckCircle2 className="w-3 h-3 mr-1" /> Authority Resolution Proof
              </div>
              <div className="aspect-square rounded-2xl overflow-hidden bg-gray-100 border-2 border-blue-200 relative">
                <ImageWithFallback 
                  src={incident.media_url_resolved} 
                  alt="After" 
                  fallbackText="No resolution photo provided"
                />
              </div>
            </div>
          )}
        </div>

        <div className="bg-gray-50 rounded-2xl p-4 border border-gray-100 mb-6">
          <h4 className="font-bold text-sm mb-2">Original Description</h4>
          <p className="text-sm text-gray-600 leading-relaxed">{incident.description}</p>
        </div>

        {/* Community Verification Audit Section */}
        <div className="bg-slate-50 border border-slate-100 rounded-2xl p-5 mb-6">
          <div className="flex items-center gap-2 mb-4">
            <ShieldCheck className="w-4 h-4 text-[#1A73E8]" />
            <span className="text-xs font-black text-slate-800 uppercase tracking-wider">Community Verification Audit</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {/* Trust Score Card */}
            <div className="bg-white p-4 rounded-xl border border-slate-100 flex flex-col items-center justify-center text-center">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Trust Score</span>
              <div className={cn(
                "text-2xl font-black",
                (incident.trustScore !== undefined ? incident.trustScore : 10) >= 85 ? "text-emerald-600" :
                (incident.trustScore !== undefined ? incident.trustScore : 10) <= 5 ? "text-red-600" : "text-[#1A73E8]"
              )}>
                {incident.trustScore !== undefined ? incident.trustScore : 10}%
              </div>
              <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden mt-2">
                <div 
                  className={cn(
                    "h-full rounded-full transition-all duration-500",
                    (incident.trustScore !== undefined ? incident.trustScore : 10) >= 85 ? "bg-emerald-500" :
                    (incident.trustScore !== undefined ? incident.trustScore : 10) <= 5 ? "bg-red-500" : "bg-[#1A73E8]"
                  )}
                  style={{ width: `${Math.min(100, Math.max(0, incident.trustScore !== undefined ? incident.trustScore : 10))}%` }}
                />
              </div>
            </div>

            {/* Agreed (Upvotes) Card */}
            <div className="bg-white p-4 rounded-xl border border-slate-100 flex flex-col items-center justify-center text-center">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Citizen Agreed</span>
              <div className="flex items-center gap-1.5">
                <ThumbsUp className="w-4 h-4 text-emerald-500" />
                <span className="text-2xl font-black text-slate-800">{incident.upvoted_by?.length || 0}</span>
              </div>
              <span className="text-[9px] text-gray-400 mt-2">Upvotes</span>
            </div>

            {/* Disagreed (Downvotes) Card */}
            <div className="bg-white p-4 rounded-xl border border-slate-100 flex flex-col items-center justify-center text-center">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Citizen Disagreed</span>
              <div className="flex items-center gap-1.5">
                <ThumbsDown className="w-4 h-4 text-red-500" />
                <span className="text-2xl font-black text-slate-800">{incident.downvoted_by?.length || 0}</span>
              </div>
              <span className="text-[9px] text-gray-400 mt-2">Downvotes</span>
            </div>
          </div>

          {/* Audit Verification status message */}
          <div className="mt-4 pt-4 border-t border-slate-100/80 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#1A73E8] animate-pulse"></span>
            <span className="text-xs font-bold text-slate-700">
              {(incident.trustScore !== undefined ? incident.trustScore : 10) >= 85 
                ? "Community Verified: This incident is marked credible by the citizen network."
                : (incident.trustScore !== undefined ? incident.trustScore : 10) <= 5
                  ? "Auto Dropped: Insufficient community trust score."
                  : "Awaiting Community Verification: Citizen network currently auditing."}
            </span>
          </div>
        </div>

        {isRejected && (
          <div className="bg-red-50 border border-red-200 text-red-800 p-4 rounded-xl text-xs mb-8">
            <p className="font-bold mb-1 text-sm text-red-900">Department Rejected This Issue</p>
            <p className="leading-relaxed">
              {isReporter 
                ? "The responsible department has reviewed and rejected this report. Since you reported this issue, you can Appeal this rejection if you believe the issue is still active. Alternatively, you can accept the rejection."
                : "The responsible department has reviewed and rejected this report. As a citizen, you can audit this rejection. If you agree that the report is incorrect or fake, please click 'Confirm Rejection' below to close it."}
            </p>
          </div>
        )}

        {isAppealed && (
          <div className="bg-amber-50 border border-amber-200 text-amber-800 p-4 rounded-xl text-xs mb-8">
            <p className="font-bold mb-1 text-sm text-amber-900">Issue Re-submitted via Appeal</p>
            <p className="leading-relaxed">
              This issue has been appealed by the reporter and has been moved back to the unresolved queue. The department is now required to resolve this issue and cannot reject it again.
            </p>
          </div>
        )}
      </div>

      <div className="p-4 border-t border-gray-100 bg-white sticky bottom-0">
        {isMarkedResolved && (
          <div className="grid grid-cols-2 gap-3">
            <button 
              onClick={() => handleAuditVote(false)}
              className="py-3 rounded-xl font-bold text-sm flex flex-col items-center justify-center gap-1 bg-gray-100 border-none text-gray-700 hover:bg-gray-200 transition-colors"
            >
              <ThumbsDown className="w-5 h-5" />
              <span>Reject / Still Broken</span>
            </button>
            <button 
              onClick={() => handleAuditVote(true)}
              className="py-3 rounded-xl font-bold text-sm flex flex-col items-center justify-center gap-1 bg-green-600 text-white hover:bg-green-700 transition-colors"
            >
              <ThumbsUp className="w-5 h-5" />
              <span>Confirm Resolution</span>
            </button>
          </div>
        )}

        {isClosed && (
          <div className="grid grid-cols-1">
            <button 
              onClick={handleReopen}
              className="py-3 rounded-xl font-bold text-sm flex flex-col items-center justify-center gap-1 bg-amber-50 text-amber-600 border border-amber-100 hover:bg-amber-100 transition-colors"
            >
              <RotateCcw className="w-5 h-5" />
              <span>Reopen Issue</span>
            </button>
          </div>
        )}

        {isRejected && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {isReporter ? (
              <>
                <button 
                  onClick={handleAppeal}
                  className="py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-lg shadow-blue-100"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Appeal Rejection</span>
                </button>
                <button 
                  onClick={handleApproveRejection}
                  className="py-3 bg-red-50 hover:bg-red-100 text-red-700 border border-red-100 rounded-xl font-bold text-sm transition-colors"
                >
                  Accept Rejection (-50 Rep)
                </button>
              </>
            ) : (
              <button 
                onClick={handleApproveRejection}
                className="w-full md:col-span-2 py-3 bg-red-600 hover:bg-red-700 text-white rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-lg shadow-red-100"
              >
                <ThumbsDown className="w-4 h-4" />
                <span>Confirm & Approve Rejection</span>
              </button>
            )}
          </div>
        )}

        {isOpen && incident.current_status !== 'In Progress' && (
          <div className="flex gap-3 justify-center">
            <button 
              onClick={() => handleVote('up')} 
              className={cn(
                "py-3 px-8 rounded-xl font-bold text-sm flex flex-col items-center justify-center gap-1 transition-colors flex-1",
                incident.upvoted_by?.includes(currentUserId || '') ? "bg-blue-50 text-blue-600 border border-blue-100" : "bg-gray-50 text-gray-500 border border-gray-100 hover:bg-gray-100"
              )}
            >
              <ThumbsUp className="w-5 h-5" />
              <span>Agree</span>
            </button>
            <button 
              onClick={() => handleVote('down')} 
              className={cn(
                "py-3 px-8 rounded-xl font-bold text-sm flex flex-col items-center justify-center gap-1 transition-colors flex-1",
                incident.downvoted_by?.includes(currentUserId || '') ? "bg-red-50 text-red-600 border border-red-100" : "bg-gray-50 text-gray-500 border border-gray-100 hover:bg-gray-100"
              )}
            >
              <ThumbsDown className="w-5 h-5" />
              <span>Disagree</span>
            </button>
          </div>
        )}

        {incident.current_status === 'In Progress' && (
          <div className="bg-blue-50 border border-blue-200 text-blue-800 p-4 rounded-xl text-center font-bold text-xs flex items-center justify-center gap-2">
            <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse shrink-0"></span>
            <span>This issue is In Progress. Voting is closed.</span>
          </div>
        )}
      </div>
    </div>
  );
}
