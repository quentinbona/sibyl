import { useEffect, useRef } from 'react';
import {
  buildModuleUrl, Cartesian2, Cartesian3, Color,
  ColorMaterialProperty, ConstantProperty, Entity, GeoJsonDataSource, GeographicTilingScheme,
  ImageryLayer, LabelStyle,
  ScreenSpaceEventHandler, ScreenSpaceEventType, TileMapServiceImageryProvider,
  VerticalOrigin, Viewer,
} from 'cesium';
import 'cesium/Build/Cesium/Widgets/widgets.css';
import type { ConflictEvent, Observation } from './api';
import { countriesGeoJson } from './world';

interface GlobeProps {
  observations: Observation[];
  selected: string | null;
  onSelect: (id: string) => void;
  selectedCountry: string | null;
  onCountrySelect: (id: string, name: string) => void;
  conflictEvents: ConflictEvent[];
  selectedConflict: string | null;
  onConflictSelect: (id: string) => void;
}

const teal = Color.fromCssColorString('#65ead7');
const ink = Color.fromCssColorString('#07161e');

function addGrid(viewer: Viewer) {
  const material = Color.fromCssColorString('#b4e3e1').withAlpha(0.18);
  const addLine = (coordinates: number[]) => {
    viewer.entities.add({
      polyline: { positions: Cartesian3.fromDegreesArray(coordinates), width: 1, material },
    });
  };
  for (let lat = -60; lat <= 60; lat += 30) {
    const points: number[] = [];
    for (let lon = -180; lon <= 180; lon += 3) points.push(lon, lat);
    addLine(points);
  }
  for (let lon = -180; lon < 180; lon += 30) {
    const points: number[] = [];
    for (let lat = -90; lat <= 90; lat += 5) points.push(lon, lat);
    addLine(points);
  }
}

function styleCountryEntities(entities: Map<string, Entity>, selectedCountry: string | null) {
  for (const [id, entity] of entities) {
    if (!entity.polygon) continue;
    const active = id === selectedCountry;
    entity.polygon.material = new ColorMaterialProperty(
      active
        ? teal.withAlpha(0.25)
        : Color.fromCssColorString('#17272d').withAlpha(0.12),
    );
    entity.polygon.outlineColor = new ConstantProperty(
      active ? teal : Color.fromCssColorString('#617b80'),
    );
  }
}

export default function Globe({
  observations,
  selected,
  onSelect,
  selectedCountry,
  onCountrySelect,
  conflictEvents,
  selectedConflict,
  onConflictSelect,
}: GlobeProps) {
  const host = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<Viewer | null>(null);
  const markers = useRef(new Map<string, Entity>());
  const conflictMarkers = useRef(new Map<string, Entity>());
  const countryEntities = useRef(new Map<string, Entity>());
  const failure = useRef<HTMLParagraphElement>(null);
  const callbacks = useRef({ onSelect, onCountrySelect, onConflictSelect });
  const selectedCountryRef = useRef(selectedCountry);
  const lastFocus = useRef<string | null>(null);

  useEffect(() => {
    callbacks.current = { onSelect, onCountrySelect, onConflictSelect };
    selectedCountryRef.current = selectedCountry;
  }, [onSelect, onCountrySelect, onConflictSelect, selectedCountry]);

  useEffect(() => {
    if (!host.current) return;
    const currentMarkers = markers.current;
    const currentConflictMarkers = conflictMarkers.current;
    const currentCountries = countryEntities.current;
    let viewer: Viewer;
    try {
      const layer = ImageryLayer.fromProviderAsync(TileMapServiceImageryProvider.fromUrl(
        buildModuleUrl('Assets/Textures/NaturalEarthII'),
        { tilingScheme: new GeographicTilingScheme() },
      ));
      layer.saturation = 0.65;
      layer.brightness = 0.88;
      layer.contrast = 1.12;
      viewer = new Viewer(host.current, {
        baseLayer: layer, baseLayerPicker: false, geocoder: false, homeButton: false,
        fullscreenButton: false, vrButton: false, animation: false, timeline: false,
        sceneModePicker: false, navigationHelpButton: false, infoBox: false,
        selectionIndicator: false, skyBox: false, requestRenderMode: true,
        maximumRenderTimeChange: Infinity,
      });
    } catch {
      if (failure.current) failure.current.hidden = false;
      return;
    }
    viewerRef.current = viewer;
    const scene = viewer.scene;
    scene.backgroundColor = Color.fromCssColorString('#071019');
    scene.globe.baseColor = ink;
    scene.globe.depthTestAgainstTerrain = true;
    if (scene.sun) scene.sun.show = false;
    if (scene.moon) scene.moon.show = false;
    scene.screenSpaceCameraController.minimumZoomDistance = 100_000;
    scene.screenSpaceCameraController.maximumZoomDistance = 40_000_000;
    viewer.camera.setView({ destination: Cartesian3.fromDegrees(-30, 24, 16_500_000) });
    addGrid(viewer);
    let disposed = false;
    void GeoJsonDataSource.load(countriesGeoJson, {
      clampToGround: true,
      stroke: Color.fromCssColorString('#617b80'),
      strokeWidth: 1,
      fill: Color.fromCssColorString('#17272d').withAlpha(0.12),
    }).then(dataSource => viewer.dataSources.add(dataSource)).then(dataSource => {
      if (disposed) return;
      for (const entity of dataSource.entities.values) {
        const properties = entity.properties?.getValue(viewer.clock.currentTime);
        const id = properties?.mapId;
        if (typeof id !== 'string' || !entity.polygon) continue;
        countryEntities.current.set(id, entity);
        entity.polygon.outline = new ConstantProperty(true);
      }
      styleCountryEntities(countryEntities.current, selectedCountryRef.current);
    }).catch(() => {
      if (!disposed && failure.current) failure.current.hidden = false;
    });
    const handler = new ScreenSpaceEventHandler(scene.canvas);
    handler.setInputAction((event: { position: Cartesian2 }) => {
      const picked = scene.pick(event.position);
      if (picked?.id instanceof Entity && conflictMarkers.current.has(picked.id.id)) {
        callbacks.current.onConflictSelect(picked.id.id);
      } else if (picked?.id instanceof Entity && markers.current.has(picked.id.id)) {
        callbacks.current.onSelect(picked.id.id);
      } else if (picked?.id instanceof Entity) {
        const country = [...countryEntities.current.entries()]
          .find(([, entity]) => entity.id === picked.id.id);
        const properties = country?.[1].properties?.getValue(viewer.clock.currentTime);
        if (country && typeof properties?.name === 'string') {
          callbacks.current.onCountrySelect(country[0], properties.name);
        }
      }
    }, ScreenSpaceEventType.LEFT_CLICK);
    return () => {
      disposed = true;
      handler.destroy();
      currentMarkers.clear();
      currentConflictMarkers.clear();
      currentCountries.clear();
      viewerRef.current = null;
      lastFocus.current = null;
      viewer.destroy();
    };
  }, []);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    styleCountryEntities(countryEntities.current, selectedCountry);
    viewer.scene.requestRender();
  }, [selectedCountry]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    for (const marker of markers.current.values()) viewer.entities.remove(marker);
    markers.current.clear();
    for (const item of observations) {
      const active = item.id === selected;
      const marker = viewer.entities.add({
        id: item.id,
        position: Cartesian3.fromDegrees(item.longitude, item.latitude, 3000),
        point: {
          pixelSize: active ? 15 : 10, color: active ? Color.WHITE : teal,
          outlineColor: active ? teal : ink, outlineWidth: active ? 3 : 2,
        },
        label: active ? {
          text: item.title, font: '14px sans-serif', style: LabelStyle.FILL_AND_OUTLINE,
          fillColor: Color.WHITE, outlineColor: ink, outlineWidth: 4,
          verticalOrigin: VerticalOrigin.BOTTOM, pixelOffset: new Cartesian2(0, -13),
        } : undefined,
      });
      markers.current.set(item.id, marker);
    }
    const item = observations.find((observation) => observation.id === selected);
    if (item && lastFocus.current !== selected) {
      const point = Cartesian3.fromDegrees(item.longitude, item.latitude);
      const normal = viewer.scene.globe.ellipsoid.geodeticSurfaceNormal(point);
      const toCamera = Cartesian3.subtract(viewer.camera.positionWC, point, new Cartesian3());
      const onNearSide = Cartesian3.dot(normal, toCamera) > 0;
      const canvas = viewer.scene.canvas;
      const pixel = viewer.scene.cartesianToCanvasCoordinates(point);
      if (!onNearSide || !pixel || pixel.x < 0 || pixel.y < 0 ||
          pixel.x > canvas.clientWidth || pixel.y > canvas.clientHeight) {
        viewer.camera.flyTo({
          destination: Cartesian3.fromDegrees(item.longitude, item.latitude, 12_000_000),
          duration: 1.2,
        });
      }
    }
    lastFocus.current = selected;
    viewer.scene.requestRender();
  }, [observations, selected]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    for (const marker of conflictMarkers.current.values()) viewer.entities.remove(marker);
    conflictMarkers.current.clear();
    for (const event of conflictEvents) {
      if (event.latitude === null || event.longitude === null) continue;
      const active = event.id === selectedConflict;
      const marker = viewer.entities.add({
        id: event.id,
        position: Cartesian3.fromDegrees(event.longitude, event.latitude, 3000),
        point: {
          pixelSize: active ? 15 : 10,
          color: active ? Color.WHITE : Color.fromCssColorString('#d4a960'),
          outlineColor: active ? Color.fromCssColorString('#d4a960') : ink,
          outlineWidth: active ? 3 : 2,
        },
      });
      conflictMarkers.current.set(event.id, marker);
    }
    viewer.scene.requestRender();
  }, [conflictEvents, selectedConflict]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || !selectedConflict) return;
    const event = conflictEvents.find(item => item.id === selectedConflict);
    if (event?.latitude === null || event?.latitude === undefined ||
        event.longitude === null || event.longitude === undefined) return;
    viewer.camera.flyTo({
      destination: Cartesian3.fromDegrees(event.longitude, event.latitude, 12_000_000),
      duration: 1.2,
    });
  }, [conflictEvents, selectedConflict]);

  return (
    <div style={{ position: 'absolute', inset: 0 }} aria-label="Interactive observation globe">
      <div ref={host} style={{ height: '100%', width: '100%' }} />
      <p ref={failure} hidden role="status" style={{ position: 'absolute', top: '40%', width: '100%', textAlign: 'center' }}>
        The globe requires WebGL. Observations are available in the list.
      </p>
    </div>
  );
}
