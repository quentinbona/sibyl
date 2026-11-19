import { useEffect, useRef } from 'react';
import {
  buildModuleUrl, Cartesian2, Cartesian3, Color,
  Entity, GeographicTilingScheme, ImageryLayer, LabelStyle,
  ScreenSpaceEventHandler, ScreenSpaceEventType, TileMapServiceImageryProvider,
  VerticalOrigin, Viewer,
} from 'cesium';
import 'cesium/Build/Cesium/Widgets/widgets.css';
import type { Observation } from './api';

interface GlobeProps {
  observations: Observation[];
  selected: string | null;
  onSelect: (id: string) => void;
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

export default function Globe({ observations, selected, onSelect }: GlobeProps) {
  const host = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<Viewer | null>(null);
  const markers = useRef(new Map<string, Entity>());
  const failure = useRef<HTMLParagraphElement>(null);
  const selectRef = useRef(onSelect);
  const lastFocus = useRef<string | null>(null);

  useEffect(() => { selectRef.current = onSelect; }, [onSelect]);

  useEffect(() => {
    if (!host.current) return;
    const currentMarkers = markers.current;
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
    const handler = new ScreenSpaceEventHandler(scene.canvas);
    handler.setInputAction((event: { position: Cartesian2 }) => {
      const picked = scene.pick(event.position);
      if (picked?.id instanceof Entity && markers.current.has(picked.id.id)) {
        selectRef.current(picked.id.id);
      }
    }, ScreenSpaceEventType.LEFT_CLICK);
    return () => {
      handler.destroy();
      currentMarkers.clear();
      viewerRef.current = null;
      lastFocus.current = null;
      viewer.destroy();
    };
  }, []);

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

  return (
    <div style={{ position: 'absolute', inset: 0 }} aria-label="Interactive observation globe">
      <div ref={host} style={{ height: '100%', width: '100%' }} />
      <p ref={failure} hidden role="status" style={{ position: 'absolute', top: '40%', width: '100%', textAlign: 'center' }}>
        The globe requires WebGL. Observations are available in the list.
      </p>
    </div>
  );
}
