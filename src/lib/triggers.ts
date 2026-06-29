import { 
  collection, 
  doc, 
  getDoc, 
  getDocs, 
  setDoc, 
  updateDoc, 
  deleteDoc, 
  addDoc, 
  runTransaction,
  writeBatch
} from "firebase/firestore";
import { db, auth } from "./firebase";
import { Incident, IncidentStatus } from "../types";

// Firebase error handling schema as required by system instructions
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid || null,
      email: auth.currentUser?.email || null,
      emailVerified: auth.currentUser?.emailVerified || null,
      isAnonymous: auth.currentUser?.isAnonymous || null,
      tenantId: auth.currentUser?.tenantId || null,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// -------------------------------------------------------------
// Core Mathematical Calculations
// -------------------------------------------------------------

/**
 * Calculates the dynamic vote weight (VW_u) for a user based on their Reputation Score (RS_u)
 * Formula: VW_u = 1.0 + log10(RS_u / 10)
 * Floor: RS_u >= 10 (yielding a baseline VW_u = 1.0)
 */
export function calculateVoteWeight(reputation: number): number {
  const RS = Math.max(10, reputation);
  return 1.0 + Math.log10(RS / 10);
}

/**
 * Calculates the Normalized Incident Trust Score (TS_incident) out of 100
 * Formula: TS_incident = 100 / (1 + e^(-0.5 * W_net))
 * Where:
 *   W_up = sum(VW_i for Upvoters)
 *   W_down = sum(VW_j * 1.5 for Downvoters)
 *   W_net = W_up - W_down
 */
export function calculateTrustScore(weightsUp: number[], weightsDown: number[]): { trustScore: number; wNet: number } {
  const wUp = weightsUp.reduce((sum, w) => sum + w, 0);
  const wDown = weightsDown.reduce((sum, w) => sum + (w * 1.5), 0);
  const wNet = wUp - wDown;
  const ts = 100 / (1 + 9 * Math.exp(-0.5 * wNet));
  return {
    trustScore: Math.round(ts),
    wNet
  };
}

// -------------------------------------------------------------
// Dynamic Workflow & Lifecycle Triggers
// -------------------------------------------------------------

/**
 * Trigger 1: Incident Creation Init
 * Event: A new incident document is written to /incidents.
 * Automatically write trustScore: 50 baseline and log.
 */
export async function createIncidentWithTrigger(incidentData: Partial<Incident>): Promise<string> {
  const path = "incidents";
  try {
    const docRef = doc(collection(db, path));
    const incidentId = docRef.id;

    const fullIncident = {
      ...incidentData,
      incident_id: incidentId,
      trustScore: 10,
      current_status: incidentData.current_status || 'Reported',
      created_at: incidentData.created_at || Date.now(),
      upvoted_by: [],
      downvoted_by: []
    };

    const batch = writeBatch(db);
    batch.set(docRef, fullIncident);

    // Immutable Log Creation
    const logRef = doc(collection(db, "incident_audit_ledger"));
    batch.set(logRef, {
      previous_status: null,
      new_status: fullIncident.current_status,
      actor_id: incidentData.reporter_id || "system",
      timestamp: Date.now()
    });

    await batch.commit();
    return incidentId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
    return "";
  }
}

/**
 * Trigger 2: On-Vote Calculation & Trust Score Persistence
 * Event: A user document is created or modified inside /incidents/{incidentId}/votes/{userId}
 */
export async function applyVoteWithTrigger(
  incidentId: string, 
  userId: string, 
  voteType: 'UPVOTE' | 'DOWNVOTE' | null // null indicates vote removal/undo
): Promise<void> {
  const path = `incidents/${incidentId}/votes/${userId}`;
  try {
    await runTransaction(db, async (transaction) => {
      const incidentRef = doc(db, 'incidents', incidentId);
      const voteRef = doc(db, `incidents/${incidentId}/votes`, userId);

      // 1. READ: Fetch the parent incident document inside transaction
      const incidentSnap = await transaction.get(incidentRef);
      if (!incidentSnap.exists()) {
        throw new Error(`Incident ${incidentId} does not exist.`);
      }

      const incident = incidentSnap.data() as Incident & { trustScore?: number; verified_at?: number };
      const previousStatus = incident.current_status;

      // 2. READ: Determine latest upvoters and downvoters list strictly from parent document to ensure consistency
      let upvoters = [...(incident.upvoted_by || [])];
      let downvoters = [...(incident.downvoted_by || [])];

      // Update lists based on the current user's new vote type
      if (voteType === 'UPVOTE') {
        downvoters = downvoters.filter(id => id !== userId);
        if (!upvoters.includes(userId)) {
          upvoters.push(userId);
        }
      } else if (voteType === 'DOWNVOTE') {
        upvoters = upvoters.filter(id => id !== userId);
        if (!downvoters.includes(userId)) {
          downvoters.push(userId);
        }
      } else {
        // Vote removal/undo
        upvoters = upvoters.filter(id => id !== userId);
        downvoters = downvoters.filter(id => id !== userId);
      }

      // 3. READ: Read each voting user's current reputation field from their profile in /users
      const upvoterWeights: number[] = [];
      const downvoterWeights: number[] = [];

      for (const voterId of upvoters) {
        const userRef = doc(db, 'users', voterId);
        const userSnap = await transaction.get(userRef);
        let reputation = 10; // Baseline default if not found
        if (userSnap.exists()) {
          const uData = userSnap.data();
          const rawRep = uData.reputation !== undefined ? uData.reputation : uData.hero_score;
          if (rawRep !== undefined) {
            const num = Number(rawRep);
            if (!isNaN(num)) {
              reputation = num;
            }
          }
        }
        upvoterWeights.push(calculateVoteWeight(reputation));
      }

      for (const voterId of downvoters) {
        const userRef = doc(db, 'users', voterId);
        const userSnap = await transaction.get(userRef);
        let reputation = 10; // Baseline default if not found
        if (userSnap.exists()) {
          const uData = userSnap.data();
          const rawRep = uData.reputation !== undefined ? uData.reputation : uData.hero_score;
          if (rawRep !== undefined) {
            const num = Number(rawRep);
            if (!isNaN(num)) {
              reputation = num;
            }
          }
        }
        downvoterWeights.push(calculateVoteWeight(reputation));
      }

      // 4. CALCULATIONS: Calculate trustScore using mathematical blueprint
      const { trustScore } = calculateTrustScore(upvoterWeights, downvoterWeights);

      let newStatus: IncidentStatus = incident.current_status;
      let verifiedAt: number | undefined = incident.verified_at;

      // Evaluate State Transitions (Gate A and Gate B)
      // Gate A: If trustScore >= 85 AND current status == "Reported", change status to Community_Verified
      if (trustScore >= 85 && previousStatus === 'Reported') {
        newStatus = 'Community_Verified';
        verifiedAt = Date.now();
      }
      // Gate B: If trustScore <= 5, change status to Auto_Dropped
      else if (trustScore <= 5) {
        newStatus = 'Auto_Dropped';
      }

      // 5. WRITE ACTION: Create, modify or delete the vote document inside transaction
      if (voteType === null) {
        transaction.delete(voteRef);
      } else {
        transaction.set(voteRef, {
          vote_type: voteType,
          user_id: userId,
          timestamp: Date.now()
        }, { merge: true });
      }

      // Update parent incident document
      const updatePayload: any = {
        trustScore,
        upvoted_by: upvoters,
        downvoted_by: downvoters,
        score: upvoters.length - downvoters.length, // Keep score synced for old UI
        current_status: newStatus
      };

      if (verifiedAt) {
        updatePayload.verified_at = verifiedAt;
      }

      transaction.update(incidentRef, updatePayload);

      // Push audit log if status transition occurred
      if (previousStatus !== newStatus) {
        const logRef = doc(collection(db, "incident_audit_ledger"));
        transaction.set(logRef, {
          previous_status: previousStatus,
          new_status: newStatus,
          actor_id: userId,
          timestamp: Date.now()
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Trigger 3: Authority Acceptance Reward Phase
 * Event: An administrative or authority user modifies an incident's status from Community_Verified to Assigned.
 * Atomic batch/transaction updates reporter reputation (+50) and upvoters (+10)
 */
export async function transitionToAssignedWithTrigger(incidentId: string, actorId: string): Promise<void> {
  const path = `incidents/${incidentId}`;
  try {
    // 1. READ: Read all sub-collection records inside /incidents/{incidentId}/votes BEFORE transaction
    const votesColRef = collection(db, `incidents/${incidentId}/votes`);
    const votesSnap = await getDocs(votesColRef);

    const upvoterIds: string[] = [];
    votesSnap.docs.forEach((vDoc) => {
      const vData = vDoc.data();
      if (vData.vote_type === 'UPVOTE') {
        upvoterIds.push(vDoc.id);
      }
    });

    await runTransaction(db, async (transaction) => {
      const incidentRef = doc(db, 'incidents', incidentId);

      // 2. READ: Fetch parent incident inside transaction
      const incidentSnap = await transaction.get(incidentRef);
      if (!incidentSnap.exists()) {
        throw new Error(`Incident ${incidentId} not found.`);
      }

      const incident = incidentSnap.data() as Incident;
      const previousStatus = incident.current_status;

      // 3. READ: Fetch the reporter profile inside transaction
      let reporterSnap = null;
      let reporterRef = null;
      if (incident.reporter_id) {
        reporterRef = doc(db, 'users', incident.reporter_id);
        reporterSnap = await transaction.get(reporterRef);
      }

      // 4. READ: Fetch all upvoter profiles inside transaction
      const upvoterSnaps: { userId: string; snap: any }[] = [];
      for (const voterId of upvoterIds) {
        const voterRef = doc(db, 'users', voterId);
        const vSnap = await transaction.get(voterRef);
        upvoterSnaps.push({ userId: voterId, snap: vSnap });
      }

      // --- ALL READS FINISHED ---

      // 5. WRITE: Status change from Community_Verified to Assigned
      transaction.update(incidentRef, {
        current_status: 'Assigned'
      });

      // 6. WRITE: Increment reporter profile reputation by 50 (ensuring floor bounds)
      if (reporterRef && reporterSnap) {
        let rep = 100;
        let hero = 100;
        if (reporterSnap.exists()) {
          const rData = reporterSnap.data();
          rep = rData.reputation !== undefined ? rData.reputation : (rData.hero_score !== undefined ? rData.hero_score : 100);
          hero = rData.hero_score !== undefined ? rData.hero_score : 100;
        }

        const newRep = Math.max(10, rep + 50);
        const newHero = Math.max(10, hero + 50);

        transaction.set(reporterRef, {
          reputation: newRep,
          hero_score: newHero
        }, { merge: true });
      }

      // 7. WRITE: Increment upvoter profiles reputation by 10 (ensuring floor bounds)
      for (const { userId, snap } of upvoterSnaps) {
        let voterRep = 100;
        let voterHero = 100;
        if (snap.exists()) {
          const vProfile = snap.data();
          voterRep = vProfile.reputation !== undefined ? vProfile.reputation : (vProfile.hero_score !== undefined ? vProfile.hero_score : 100);
          voterHero = vProfile.hero_score !== undefined ? vProfile.hero_score : 100;
        }

        const newVoterRep = Math.max(10, voterRep + 10);
        const newVoterHero = Math.max(10, voterHero + 10);

        transaction.set(doc(db, 'users', userId), {
          reputation: newVoterRep,
          hero_score: newVoterHero
        }, { merge: true });
      }

      // 8. WRITE: Immutable Log to /incident_audit_ledger
      const logRef = doc(collection(db, "incident_audit_ledger"));
      transaction.set(logRef, {
        previous_status: previousStatus,
        new_status: 'Assigned',
        actor_id: actorId,
        timestamp: Date.now()
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Trigger 4: Resolution Turnaround Time (RTT) Calculation
 * Event: An authority user updates an incident status to Marked_Resolved
 */
export async function transitionToResolvedWithTrigger(
  incidentId: string, 
  mediaUrlResolved: string | null, 
  actorId: string
): Promise<void> {
  const path = `incidents/${incidentId}`;
  try {
    await runTransaction(db, async (transaction) => {
      const incidentRef = doc(db, 'incidents', incidentId);
      const incidentSnap = await transaction.get(incidentRef);

      if (!incidentSnap.exists()) {
        throw new Error(`Incident ${incidentId} not found.`);
      }

      const incident = incidentSnap.data() as Incident & { verified_at?: number };
      const previousStatus = incident.current_status;

      // Calculate elapsed time (RTT)
      // RTT = Timestamp(Now) - Timestamp(incident.verified_at)
      const verifiedAt = incident.verified_at || incident.created_at || Date.now();
      const rttSeconds = Math.max(0, Math.round((Date.now() - verifiedAt) / 1000));

      const updatePayload: any = {
        current_status: 'Marked_Resolved',
        resolved_at: Date.now(),
        rttSeconds
      };

      if (mediaUrlResolved) {
        updatePayload.media_url_resolved = mediaUrlResolved;
      }

      transaction.update(incidentRef, updatePayload);

      // Write Immutable Log to /incident_audit_ledger
      const logRef = doc(collection(db, "incident_audit_ledger"));
      transaction.set(logRef, {
        previous_status: previousStatus,
        new_status: 'Marked_Resolved',
        actor_id: actorId,
        timestamp: Date.now()
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * General helper to update status and create an immutable log for any other transition
 */
export async function updateIncidentStatusWithTrigger(
  incidentId: string, 
  newStatus: IncidentStatus, 
  actorId: string,
  extraFields: Record<string, any> = {}
): Promise<void> {
  const path = `incidents/${incidentId}`;
  try {
    await runTransaction(db, async (transaction) => {
      const incidentRef = doc(db, 'incidents', incidentId);
      const incidentSnap = await transaction.get(incidentRef);

      if (!incidentSnap.exists()) {
        throw new Error(`Incident ${incidentId} not found.`);
      }

      const incident = incidentSnap.data() as Incident;
      const previousStatus = incident.current_status;

      transaction.update(incidentRef, {
        current_status: newStatus,
        ...extraFields
      });

      // Write Immutable Log to /incident_audit_ledger
      const logRef = doc(collection(db, "incident_audit_ledger"));
      transaction.set(logRef, {
        previous_status: previousStatus,
        new_status: newStatus,
        actor_id: actorId,
        timestamp: Date.now()
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Safely updates user reputation ensuring floor bounds of 10 and transactional batching
 */
export async function adjustUserReputation(
  userId: string, 
  delta: number, 
  actorId: string
): Promise<void> {
  const path = `users/${userId}`;
  try {
    await runTransaction(db, async (transaction) => {
      const userRef = doc(db, 'users', userId);
      const userSnap = await transaction.get(userRef);

      let rep = 100;
      let hero = 100;
      if (userSnap.exists()) {
        const uData = userSnap.data();
        rep = uData.reputation !== undefined ? uData.reputation : (uData.hero_score !== undefined ? uData.hero_score : 100);
        hero = uData.hero_score !== undefined ? uData.hero_score : 100;
      }

      const newRep = Math.max(10, rep + delta);
      const newHero = Math.max(10, hero + delta);

      transaction.set(userRef, {
        reputation: newRep,
        hero_score: newHero
      }, { merge: true });

      // Write Immutable Log to /incident_audit_ledger
      const logRef = doc(collection(db, "incident_audit_ledger"));
      transaction.set(logRef, {
        previous_status: 'reputation_adjust_pre',
        new_status: 'reputation_adjust_post',
        actor_id: actorId,
        timestamp: Date.now(),
        meta: { userId, delta, previousRep: rep, newRep }
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
