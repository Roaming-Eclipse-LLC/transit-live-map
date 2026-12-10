import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';

import { useVehicles } from '../../hooks/useVehicles';
import { createArrowImage } from '../../utils/arrowImage';
import { LoadingOverlay } from '../LoadingOverlay';
import { VehiclePanel } from '../VehiclePanel';

import type { VehiclePosition } from '../../types/vehicle';
import styles from './Map.module.scss';

maplibregl.setWorkerUrl(workerUrl);

interface Props {
  hideLoadingOverlay?: boolean;
  consented?: boolean;
}

const MAPTILER_KEY = import.meta.env.VITE_MAPTILER_KEY;
const SOURCE_ID = 'vehicles';

const LAYER_ID = 'vehicle-arrows';
const IMAGE_ID = 'vehicle-arrow';

const SELECTED_LAYER_ID = 'vehicle-arrows-selected';
const SELECTED_IMAGE_ID = 'vehicle-arrow-selected';

const Map = ({ hideLoadingOverlay, consented = true }: Props) => {
  const mapContainer = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);

  const [mapLoaded, setMapLoaded] = useState(false);
  const [selectedVehicle, setSelectedVehicle] =
    useState<VehiclePosition | null>(null);

  const vehicles = useVehicles();

  useEffect(() => {
    if (map.current || !mapContainer.current) {
      return;
    }

    if (!MAPTILER_KEY) {
      throw new Error('Missing VITE_MAPTILER_KEY in .env');
    }

    map.current = new maplibregl.Map({
      container: mapContainer.current,
      style: `https://api.maptiler.com/maps/streets-v2/style.json?key=${MAPTILER_KEY}`,
      center: [-71.0589, 42.3601], // Current location of the MBTA (Boston, MA)
      zoom: 12,
    });

    map.current.on('load', () => {
      if (!map.current) {
        return;
      }

      const arrowImage = createArrowImage(40);
      map.current.addImage(IMAGE_ID, arrowImage);

      map.current.addSource(SOURCE_ID, {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: [],
        },
      });

      map.current.addLayer({
        id: LAYER_ID,
        type: 'symbol',
        source: SOURCE_ID,
        layout: {
          'icon-image': IMAGE_ID,
          'icon-size': 0.6,
          'icon-rotate': ['coalesce', ['get', 'bearing'], 0],
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
        },
      });

      const selectedArrowImage = createArrowImage(52, '#ff4757', '#000000');
      map.current.addImage(SELECTED_IMAGE_ID, selectedArrowImage);

      map.current.addLayer({
        id: SELECTED_LAYER_ID,
        type: 'symbol',
        source: SOURCE_ID,
        filter: ['==', ['get', 'id'], ''],
        layout: {
          'icon-image': SELECTED_IMAGE_ID,
          'icon-size': 0.7,
          'icon-rotate': ['coalesce', ['get', 'bearing'], 0],
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
        },
      });

      map.current.on('click', LAYER_ID, (e) => {
        if (!map.current) {
          return;
        }

        const features = map.current.queryRenderedFeatures(e.point, {
          layers: [LAYER_ID],
        });

        if (!features || features.length === 0) {
          return;
        }

        const props = features[0].properties as VehiclePosition;
        setSelectedVehicle(props);

        map.current.setFilter(SELECTED_LAYER_ID, [
          '==',
          ['get', 'id'],
          props.id,
        ]);
      });

      map.current.on('click', (e) => {
        const features = map.current?.queryRenderedFeatures(e.point, {
          layers: [LAYER_ID],
        });

        if (!features || features.length === 0) {
          setSelectedVehicle(null);

          map.current?.setFilter(SELECTED_LAYER_ID, ['==', ['get', 'id'], '']);
        }
      });

      map.current.on('mouseenter', LAYER_ID, () => {
        if (!map.current) {
          return;
        }

        map.current.getCanvas().style.cursor = 'pointer';
      });

      map.current.on('mouseleave', LAYER_ID, () => {
        if (!map.current) {
          return;
        }

        map.current.getCanvas().style.cursor = '';
      });

      setMapLoaded(true);
    });

    return () => {
      map.current?.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const m = map.current;

    if (!m || !mapLoaded) {
      return;
    }

    const source = m.getSource(SOURCE_ID) as maplibregl.GeoJSONSource;

    if (!source) {
      return;
    }

    if (!consented) {
      source.setData({
        type: 'FeatureCollection',
        features: [],
      });

      return;
    }

    source.setData({
      type: 'FeatureCollection',
      features: vehicles.map((v) => ({
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: [v.longitude, v.latitude],
        },
        properties: {
          id: v.id,
          routeId: v.routeId,
          ...(v.bearing !== undefined && { bearing: v.bearing }),
          ...(v.speed !== undefined && { speed: v.speed }),
          timestamp: v.timestamp,
        },
      })),
    });
  }, [vehicles, mapLoaded, consented]);

  const isLoading = !mapLoaded || vehicles.length === 0;

  const clearSelection = () => {
    setSelectedVehicle(null);
    map.current?.setFilter(SELECTED_LAYER_ID, ['==', ['get', 'id'], '']);
  };

  return (
    <div className={styles.mapWrapper}>
      {isLoading && !hideLoadingOverlay && <LoadingOverlay />}
      <div ref={mapContainer} className={styles.mapContainer} />
      <VehiclePanel vehicle={selectedVehicle} onClose={clearSelection} />
    </div>
  );
};

export { Map };
