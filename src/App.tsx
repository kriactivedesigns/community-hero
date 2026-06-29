/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect } from 'react';
import { Camera, Map as MapIcon, List, LayoutDashboard, ShieldCheck, CheckCircle2, LogOut } from 'lucide-react';
import Dashboard from './components/Dashboard';
import ReportIssue from './components/ReportIssue';
import MinistryPortal from './components/MinistryPortal';
import IncidentDetails from './components/IncidentDetails';
import Login from './components/Login';
import { cn } from './lib/utils';
import { auth, db } from './lib/firebase';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { APIProvider } from '@vis.gl/react-google-maps';

type View = 'dashboard' | 'report' | 'ministry' | 'audit';

export default function App() {
  const [currentView, setCurrentView] = useState<View>('dashboard');
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);
  const [user, setUser] = useState<any | null>(null);
  const [userRole, setUserRole] = useState<'citizen' | 'ministry' | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [globalLocation, setGlobalLocation] = useState<{lat: number, lng: number, name: string, state?: string} | null>(null);

  useEffect(() => {
    if (!globalLocation && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(async (position) => {
        const { latitude, longitude } = position.coords;
        try {
          const response = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?latlng=${latitude},${longitude}&key=${(import.meta as any).env.VITE_GOOGLE_MAPS_API_KEY}`);
          const data = await response.json();
          const name = data.results[0]?.formatted_address || 'Current Location';
          let state = undefined;
          const addressComponents = data.results[0]?.address_components;
          if (addressComponents) {
            const stateComponent = addressComponents.find((c: any) => c.types.includes('administrative_area_level_1'));
            if (stateComponent) state = stateComponent.long_name;
          }
          setGlobalLocation({ lat: latitude, lng: longitude, name, state });
        } catch (error) {
          setGlobalLocation({ lat: latitude, lng: longitude, name: 'Current Location' });
        }
      }, () => {
        // Silent fallback if permission denied or error
        setGlobalLocation({ lat: 12.9716, lng: 77.5946, name: 'Bangalore, India', state: 'Karnataka' });
      });
    }
  }, []);

  useEffect(() => {
    let unsubscribeDoc: (() => void) | null = null;
    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      if (currentUser) {
        setLoadingAuth(true);
        setUser(currentUser);
        // Subscribe to user role
        const docRef = doc(db, 'users', currentUser.uid);
        let timeoutId: NodeJS.Timeout;
        unsubscribeDoc = onSnapshot(docRef, (docSnap) => {
          if (docSnap.exists()) {
            if (timeoutId) clearTimeout(timeoutId);
            const userData = docSnap.data();
            const role = userData.role;
            console.log('role', role)
            if (role === 'ministry' || role === 'citizen') {
              setUserRole(role);
              setUser({ uid: currentUser.uid, email: currentUser.email, ...userData }); // store additional data
              setCurrentView(role === 'ministry' ? 'ministry' : 'dashboard');
              setLoadingAuth(false);
            } else {
              signOut(auth);
            }
          } else {
            // Wait for document to be created during signup. If not created within 2s, sign out.
            timeoutId = setTimeout(() => {
              signOut(auth);
            }, 2000);
          }
        }, (error) => {
          console.error("Error fetching user role:", error);
          signOut(auth);
        });
      } else {
        setUser(null);
        setUserRole(null);
        if (unsubscribeDoc) {
          unsubscribeDoc();
          unsubscribeDoc = null;
        }
        setLoadingAuth(false);
      }
    });
    return () => {
      unsubscribeAuth();
      if (unsubscribeDoc) unsubscribeDoc();
    };
  }, []);

  const navigateToAudit = (incidentId: string) => {
    setSelectedIncidentId(incidentId);
    setCurrentView('audit');
  };

  const handleLogout = () => {
    signOut(auth);
  };

  const apiKey = (import.meta as any).env.VITE_GOOGLE_MAPS_API_KEY;

  if (loadingAuth) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-[#1A73E8] border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  if (!user) {
    return <Login />;
  }

  const content = (
    <div className="min-h-screen bg-[#F8F9FA] text-gray-900 font-sans flex flex-col">
      {/* Top Navigation - Just for switching roles/views in this prototype */}
      <header className="bg-white px-4 py-3 flex items-center justify-between sticky top-0 z-50 border-b border-gray-100">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#1A73E8]" />
          <h1 className="font-extrabold text-base tracking-tight">Community Hero</h1>
        </div>
        <div className="flex flex-col items-end mr-3">
          <div className="flex items-center gap-2 text-sm">
            {userRole === 'citizen' && (
              <span className="px-3 py-1 rounded-full font-bold bg-blue-50 text-blue-700 text-xs">Citizen</span>
            )}
            {userRole === 'ministry' && (
              <span className="px-3 py-1 rounded-full font-bold bg-blue-50 text-blue-700 text-xs">Ministry</span>
            )}
            <button 
              onClick={handleLogout}
              className="ml-1 p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-full transition-colors"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
          <span className="text-gray-500 text-[10px] mt-1 pr-9">{user.email}</span>
        </div>
      </header>

      <main className="flex-1 relative max-w-7xl mx-auto w-full">
        {currentView === 'dashboard' && <Dashboard onAudit={navigateToAudit} globalLocation={globalLocation} setGlobalLocation={setGlobalLocation} />}
        {currentView === 'report' && <ReportIssue onBack={() => setCurrentView('dashboard')} globalLocation={globalLocation} />}
        {currentView === 'ministry' && <MinistryPortal userState={user?.state} />}
        {currentView === 'audit' && selectedIncidentId && (
          <IncidentDetails incidentId={selectedIncidentId} onBack={() => setCurrentView('dashboard')} currentUserId={user?.uid} />
        )}
      </main>

      {/* Floating Action Button for Citizen */}
      {currentView === 'dashboard' && userRole === 'citizen' && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-50">
          <button 
            onClick={() => setCurrentView('report')}
            className="flex items-center gap-2 bg-[#1A73E8] hover:bg-blue-700 text-white px-6 py-3 rounded-full shadow-[0_10px_15px_-3px_rgba(26,115,232,0.4)] font-bold transition-transform active:scale-95"
          >
            <Camera className="w-5 h-5" />
            Report New Issue
          </button>
        </div>
      )}
    </div>
  );

  return apiKey ? (
    <APIProvider apiKey={apiKey} version="weekly">
      {content}
    </APIProvider>
  ) : content;
}
