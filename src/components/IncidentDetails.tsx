import { useState, useEffect } from 'react';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Incident } from '../types';
import { ThumbsUp, ThumbsDown, ArrowLeft, ShieldCheck, CheckCircle2, RotateCcw } from 'lucide-react';
import { cn } from '../lib/utils';

export default function IncidentDetails({ incidentId, onBack, currentUserId }: { incidentId: string, onBack: () => void, currentUserId?: string }) {
  const [incident, setIncident] = useState<Incident | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchIncident = async () => {
      try {
        const docRef = doc(db, 'incidents', incidentId);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          setIncident({ incident_id: docSnap.id, ...docSnap.data() } as Incident);
        }
      } catch (error) {
        console.error("Error fetching incident:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchIncident();
  }, [incidentId]);

  const handleAuditVote = async (approve: boolean) => {
    if (!incident?.incident_id) return;
    try {
      const docRef = doc(db, 'incidents', incident.incident_id);
      await updateDoc(docRef, {
        current_status: approve ? 'Closed' : 'Disputed',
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
      const docRef = doc(db, 'incidents', incident.incident_id);
      await updateDoc(docRef, {
        current_status: 'Reported',
        resolved_at: null,
        closed_at: null,
        media_url_resolved: null
      });
      onBack();
    } catch (error) {
      console.error("Error reopening incident:", error);
    }
  };

  const handleVote = async (voteType: 'up' | 'down') => {
    if (!incident || !incident.incident_id || !currentUserId) return;
    try {
      const upvotedBy = incident.upvoted_by || [];
      const downvotedBy = incident.downvoted_by || [];
      
      let newUpvoted = upvotedBy.filter(id => id !== currentUserId);
      let newDownvoted = downvotedBy.filter(id => id !== currentUserId);
      let score = incident.score || 0;

      if (upvotedBy.includes(currentUserId)) score -= 1;
      if (downvotedBy.includes(currentUserId)) score += 1;

      if (voteType === 'up' && !upvotedBy.includes(currentUserId)) {
        newUpvoted.push(currentUserId);
        score += 1;
      } else if (voteType === 'down' && !downvotedBy.includes(currentUserId)) {
        newDownvoted.push(currentUserId);
        score -= 1;
      }

      await updateDoc(doc(db, 'incidents', incident.incident_id), {
        upvoted_by: newUpvoted,
        downvoted_by: newDownvoted,
        score
      });
      
      // Update local state to reflect instantly
      setIncident({
        ...incident,
        upvoted_by: newUpvoted,
        downvoted_by: newDownvoted,
        score
      });
    } catch (error) {
      console.error("Error voting:", error);
    }
  };

  if (loading) return <div className="p-8 text-center text-gray-500">Loading details...</div>;
  if (!incident) return <div className="p-8 text-center text-red-500">Incident not found.</div>;

  const isMarkedResolved = incident.current_status === 'Marked_Resolved';
  const isClosed = ['Closed', 'Resolved'].includes(incident.current_status);
  const isOpen = !isMarkedResolved && !isClosed;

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
          <h3 className="text-lg font-bold text-slate-900">{incident.category}</h3>
          {isMarkedResolved && (
            <p className="text-[11px] text-gray-500 mt-1">Please verify if the authority's resolution proof matches reality.</p>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
          {/* Initial State */}
          <div className="space-y-2">
            <div className="text-xs uppercase font-bold text-gray-500 tracking-wider">Original Report</div>
            <div className="aspect-square rounded-2xl overflow-hidden bg-gray-100 border border-gray-200">
              <img src={incident.media_url_initial} alt="Before" className="w-full h-full object-cover" />
            </div>
          </div>
          
          {/* Resolved State */}
          {(isMarkedResolved || isClosed) && (
            <div className="space-y-2">
              <div className="text-xs uppercase font-bold text-blue-600 tracking-wider flex items-center">
                <CheckCircle2 className="w-3 h-3 mr-1" /> Authority Resolution Proof
              </div>
              <div className="aspect-square rounded-2xl overflow-hidden bg-gray-100 border-2 border-blue-200 relative">
                {incident.media_url_resolved ? (
                  <img src={incident.media_url_resolved} alt="After" className="w-full h-full object-cover" />
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center text-gray-400 text-sm">No resolution photo provided</div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="bg-gray-50 rounded-2xl p-4 border border-gray-100 mb-8">
          <h4 className="font-bold text-sm mb-2">Original Description</h4>
          <p className="text-sm text-gray-600 leading-relaxed">{incident.description}</p>
        </div>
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

        {isOpen && (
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
      </div>
    </div>
  );
}
