import { useEffect, useRef, useState } from 'react'
import { Loader } from '@googlemaps/js-api-loader'
import { PlaceItem } from '../types'

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''

const MARKER_COLORS = {
  attraction: '#3b82f6',   // blue
  restaurant: '#f97316',   // orange
  hotel: '#8b5cf6',        // purple
}

export function useGoogleMap(containerId: string) {
  const mapRef = useRef<google.maps.Map | null>(null)
  const markersRef = useRef<google.maps.Marker[]>([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!MAPS_API_KEY) {
      setError('Google Maps API key not set. Add VITE_GOOGLE_MAPS_API_KEY to .env')
      setLoaded(true)
      return
    }

    const loader = new Loader({
      apiKey: MAPS_API_KEY,
      version: 'weekly',
      libraries: ['places'],
    })

    loader.load().then(() => {
      const el = document.getElementById(containerId)
      if (!el) return
      mapRef.current = new google.maps.Map(el, {
        zoom: 12,
        center: { lat: 35.6762, lng: 139.6503 },
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: true,
        styles: mapStyles,
      })
      setLoaded(true)
    }).catch((e) => {
      setError(e.message)
      setLoaded(true)
    })
  }, [containerId])

  function clearMarkers() {
    markersRef.current.forEach((m) => m.setMap(null))
    markersRef.current = []
  }

  function addMarkers(places: PlaceItem[], category: 'attraction' | 'restaurant') {
    if (!mapRef.current) return
    const color = MARKER_COLORS[category]

    places.forEach((place, idx) => {
      if (!mapRef.current) return
      const marker = new google.maps.Marker({
        position: { lat: place.lat, lng: place.lng },
        map: mapRef.current,
        title: place.name,
        label: {
          text: String(idx + 1),
          color: '#fff',
          fontWeight: 'bold',
          fontSize: '12px',
        },
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 18,
          fillColor: color,
          fillOpacity: 1,
          strokeColor: '#fff',
          strokeWeight: 2,
        },
      })

      const infoWindow = new google.maps.InfoWindow({
        content: `
          <div style="max-width:220px;font-family:sans-serif">
            <strong style="font-size:14px">${place.name}</strong>
            <p style="margin:4px 0;color:#666;font-size:12px">${place.address}</p>
            ${place.rating ? `<span style="color:#f59e0b">★ ${place.rating}</span>` : ''}
            ${place.description ? `<p style="margin-top:6px;font-size:12px">${place.description}</p>` : ''}
          </div>
        `,
      })

      marker.addListener('click', () => {
        infoWindow.open(mapRef.current, marker)
      })

      markersRef.current.push(marker)
    })
  }

  function centerMap(lat: number, lng: number, zoom = 13) {
    mapRef.current?.setCenter({ lat, lng })
    mapRef.current?.setZoom(zoom)
  }

  function fitMarkers() {
    if (!mapRef.current || markersRef.current.length === 0) return
    const bounds = new google.maps.LatLngBounds()
    markersRef.current.forEach((m) => {
      const pos = m.getPosition()
      if (pos) bounds.extend(pos)
    })
    mapRef.current.fitBounds(bounds, 60)
  }

  return { mapRef, loaded, error, clearMarkers, addMarkers, centerMap, fitMarkers }
}

// Subtle map style
const mapStyles: google.maps.MapTypeStyle[] = [
  { elementType: 'geometry', stylers: [{ color: '#f5f5f5' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#f5f5f5' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#616161' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#c9e8f5' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
  { featureType: 'road.arterial', elementType: 'geometry', stylers: [{ color: '#e0e0e0' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#d5e8d4' }] },
]
