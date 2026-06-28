import React, { useState, useEffect, useRef } from 'react';
import { Map, AdvancedMarker, useMap, useMapsLibrary } from '@vis.gl/react-google-maps';
import { ChevronLeft, MapPin, Search } from 'lucide-react';

interface LocationPickerProps {
  onClose: () => void;
  onSelect: (loc: { lat: number, lng: number, name: string, state?: string }) => void;
  initialLocation: { lat: number, lng: number, name: string, state?: string } | null;
}

export default function LocationPicker({ onClose, onSelect, initialLocation }: LocationPickerProps) {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const geocodingLib = useMapsLibrary('geocoding');
  const [center, setCenter] = useState(initialLocation || { lat: 12.9716, lng: 77.5946 });
  const [markerPos, setMarkerPos] = useState(initialLocation || { lat: 12.9716, lng: 77.5946 });
  const [address, setAddress] = useState(initialLocation?.name || 'Selected Location');
  const [stateName, setStateName] = useState<string | undefined>(initialLocation?.state);
  
  const [inputValue, setInputValue] = useState('');
  const [predictions, setPredictions] = useState<any[]>([]);
  const [showPredictions, setShowPredictions] = useState(false);
  const autocompleteService = useRef<any>(null);

  useEffect(() => {
    if (placesLib && !autocompleteService.current) {
      autocompleteService.current = new (placesLib as any).AutocompleteService();
    }
  }, [placesLib]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setInputValue(val);
    if (!val.trim()) {
      setPredictions([]);
      setShowPredictions(false);
      return;
    }
    if (autocompleteService.current) {
      autocompleteService.current.getPlacePredictions(
        { input: val },
        (results: any, status: any) => {
          if (status === 'OK' && results) {
            setPredictions(results);
            setShowPredictions(true);
          } else {
            setPredictions([]);
            setShowPredictions(false);
          }
        }
      );
    }
  };

  const handlePredictionClick = async (prediction: any) => {
    setShowPredictions(false);
    setInputValue('');
    
    if (placesLib) {
      const place = new (placesLib as any).Place({ id: prediction.place_id });
      await place.fetchFields({ fields: ['location', 'displayName', 'addressComponents'] });
      if (place.location) {
        const lat = place.location.lat();
        const lng = place.location.lng();
        const name = place.displayName || prediction.description;
        setCenter({ lat, lng });
        setMarkerPos({ lat, lng });
        setAddress(name);
        if (place.addressComponents) {
          const stateComponent = place.addressComponents.find((c: any) => c.types.includes('administrative_area_level_1'));
          if (stateComponent) setStateName(stateComponent.longText);
        }
        if (map) {
          map.panTo({ lat, lng });
        }
      }
    }
  };

  const handleMapClick = async (e: any) => {
    if (!e.detail.latLng) return;
    const lat = e.detail.latLng.lat;
    const lng = e.detail.latLng.lng;
    setMarkerPos({ lat, lng });
    
    if (geocodingLib) {
      const geocoder = new geocodingLib.Geocoder();
      try {
        const response = await geocoder.geocode({ location: { lat, lng } });
        if (response.results && response.results[0]) {
          setAddress(response.results[0].formatted_address);
          const stateComponent = response.results[0].address_components?.find((c: any) => c.types.includes('administrative_area_level_1'));
          if (stateComponent) setStateName(stateComponent.long_name);
        } else {
          setAddress('Selected Location');
          setStateName(undefined);
        }
      } catch (error) {
        setAddress('Selected Location');
        setStateName(undefined);
      }
    }
  };

  return (
    <div className="fixed inset-0 bg-[#F8F9FA] z-[60] flex flex-col">
      <div className="flex items-center p-4 bg-white border-b border-gray-100 shadow-sm z-20">
        <button onClick={onClose} className="p-2 mr-2 hover:bg-gray-100 rounded-full transition-colors">
          <ChevronLeft className="w-6 h-6" />
        </button>
        <h2 className="text-lg font-bold flex-1">Select Location</h2>
        <button 
          onClick={() => {
            onSelect({ ...markerPos, name: address, state: stateName });
            onClose();
          }}
          className="bg-[#2D68FF] text-white px-5 py-2 rounded-full text-sm font-bold shadow-sm hover:bg-blue-600 transition-colors"
        >
          Confirm
        </button>
      </div>
      
      <div className="p-4 bg-white shadow-sm z-10 relative">
        <div className="relative flex items-center bg-white rounded-full shadow-sm border border-gray-200">
          <input 
            type="text" 
            placeholder="Search your location..." 
            value={inputValue}
            onChange={handleInputChange}
            onFocus={() => { if (predictions.length > 0) setShowPredictions(true) }}
            className="w-full pl-5 pr-14 py-3 rounded-full text-sm outline-none bg-transparent"
          />
          <button className="absolute right-1 top-1 bottom-1 aspect-square bg-[#2ea6ff] rounded-full flex items-center justify-center text-white hover:bg-blue-500 transition-colors">
            <Search className="w-5 h-5" />
          </button>
        </div>
        
        {showPredictions && predictions.length > 0 && (
          <div className="absolute left-4 right-4 top-full mt-2 bg-white rounded-xl shadow-lg border border-gray-100 max-h-60 overflow-y-auto z-50">
            {predictions.map((p) => (
              <button
                key={p.place_id}
                onClick={() => handlePredictionClick(p)}
                className="w-full text-left px-4 py-3 hover:bg-gray-50 border-b border-gray-50 last:border-0 flex items-start gap-3"
              >
                <MapPin className="w-4 h-4 text-gray-400 mt-1 flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900 truncate">{p.structured_formatting?.main_text || p.description}</p>
                  <p className="text-xs text-gray-500 truncate">{p.structured_formatting?.secondary_text || ''}</p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
      
      <div className="flex-1 relative">
        <Map
          mapId="location-picker-map"
          defaultCenter={center}
          defaultZoom={15}
          gestureHandling="greedy"
          disableDefaultUI={true}
          onClick={handleMapClick}
        >
          <AdvancedMarker position={markerPos} />
        </Map>
        
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 bg-white px-4 py-3 rounded-xl shadow-lg border border-gray-100 flex items-center gap-3 w-11/12 max-w-sm">
          <div className="bg-blue-100 p-2 rounded-full flex-shrink-0">
            <MapPin className="w-5 h-5 text-blue-600" />
          </div>
          <p className="text-sm font-medium text-gray-800 line-clamp-2">{address}</p>
        </div>
      </div>
    </div>
  );
}
