export type IncidentStatus = 
  | 'Reported' 
  | 'AI_Processed' 
  | 'Community_Verified' 
  | 'Assigned' 
  | 'In Progress'
  | 'Rejected'
  | 'Appealed'
  | 'Marked_Resolved' 
  | 'Closed' 
  | 'Disputed'
  | 'Auto_Dropped';

export interface User {
  user_id: string;
  email: string;
  role: 'citizen' | 'ministry';
  state?: string;
  hero_score: number;
  reputation?: number;
  created_at: number; // timestamp
}

export interface Incident {
  incident_id?: string;
  reporter_id: string;
  category: string;
  description: string;
  geo_cluster_id: string;
  latitude: number | string;
  longitude: number | string;
  state?: string;
  media_url_initial: string;
  media_url_resolved?: string;
  current_status: IncidentStatus;
  assigned_department: string;
  created_at: number;
  verified_at?: number;
  resolved_at?: number;
  closed_at?: number;
  pii_redactions?: {
    box_label: string;
    coordinates_normalized: number[];
  }[];
  score?: number;
  trustScore?: number;
  rttSeconds?: number;
  upvoted_by?: string[];
  downvoted_by?: string[];
  location?: {
    name: string;
  };
}

export interface Vote {
  vote_id?: string;
  incident_id: string;
  user_id: string;
  vote_type: 'VERIFY' | 'SPAM' | 'AUDIT_APPROVE' | 'AUDIT_REJECT';
  calculated_weight_applied: number;
  timestamp: number;
}
