import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { ArrowDown, ArrowUp, ChevronDown, Globe2, LocateFixed } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { getLocale, t } from "@/i18n";
import type { HomeNodeSummary } from "@/services/wsStore";
import { formatByteRateLabel } from "@/utils/format";
import { getDisplayRegionCode } from "@/utils/geo";
import { HOME_ALL_REGION } from "@/utils/homeNodes";
import { withTimeoutSignal } from "@/utils/abort";
import { landRows, regionLocations } from "./globeGeography.json";
import "@/styles/node-globe.css";

type Vector = [x: number, y: number, z: number];
type Location = [longitude: number, latitude: number];
type GlobeNode = Pick<HomeNodeSummary, "region" | "online" | "netUp" | "netDown">;

const TO_RADIANS = Math.PI / 180;
const START_VIEW: Location = [18, 22];
const LOCATIONS: Record<string, number[]> = regionLocations;

function toVector(longitude: number, latitude: number): Vector {
  const lon = longitude * TO_RADIANS;
  const lat = latitude * TO_RADIANS;
  const parallel = Math.cos(lat);
  return [Math.sin(lon) * parallel, Math.sin(lat), Math.cos(lon) * parallel];
}

const LAND = landRows.flatMap(([latitude, ...longitudes]) =>
  longitudes.map((longitude) => toVector(longitude, latitude)),
);

interface RegionGroup {
  code: string;
  location: Location;
  vector: Vector;
  total: number;
  online: number;
  netUp: number;
  netDown: number;
}

function positiveRate(rate: number) {
  return Number.isFinite(rate) && rate > 0 ? rate : 0;
}

function groupNodes(nodes: readonly GlobeNode[]) {
  const groups = new Map<string, RegionGroup>();
  let unmapped = 0;
  for (const node of nodes) {
    const code = getDisplayRegionCode(node.region);
    const coordinates = LOCATIONS[code];
    if (!coordinates) {
      unmapped += 1;
      continue;
    }
    let group = groups.get(code);
    if (!group) {
      const location: Location = [coordinates[0], coordinates[1]];
      group = { code, location, vector: toVector(...location), total: 0, online: 0, netUp: 0, netDown: 0 };
      groups.set(code, group);
    }
    group.total += 1;
    if (node.online) {
      group.online += 1;
      group.netUp += positiveRate(node.netUp);
      group.netDown += positiveRate(node.netDown);
    }
  }
  return {
    groups: [...groups.values()].sort((a, b) => b.total - a.total || a.code.localeCompare(b.code)),
    unmapped,
  };
}

function pulseLevel(rate: number) {
  if (rate >= 1024 ** 2) return "high";
  if (rate >= 32 * 1024) return "medium";
  return rate > 0 ? "low" : undefined;
}

function createProjector([longitude, latitude]: Location, x: number, y: number, radius: number) {
  const lon = longitude * TO_RADIANS;
  const lat = latitude * TO_RADIANS;
  const sinLon = Math.sin(lon);
  const cosLon = Math.cos(lon);
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  return ([vx, vy, vz]: Vector) => {
    const forward = vx * sinLon + vz * cosLon;
    return {
      x: x + radius * (vx * cosLon - vz * sinLon),
      y: y - radius * (vy * cosLat - forward * sinLat),
      depth: vy * sinLat + forward * cosLat,
    };
  };
}

async function loadVisitorRegion(signal: AbortSignal) {
  return withTimeoutSignal(async (requestSignal) => {
    const response = await fetch("/cdn-cgi/trace", { cache: "no-store", redirect: "error", signal: requestSignal });
    if (!response.ok) return null;
    return /^loc=([A-Z]{2})\s*$/m.exec(await response.text())?.[1] ?? null;
  }, 3500, signal);
}

function drawDirection(
  context: CanvasRenderingContext2D,
  project: ReturnType<typeof createProjector>,
  from: Vector,
  to: Vector,
) {
  const cosine = Math.max(-1, Math.min(1, from[0] * to[0] + from[1] * to[1] + from[2] * to[2]));
  if (cosine > 0.999999) return;
  const angle = Math.acos(cosine);
  let tangent: Vector = [to[0] - from[0] * cosine, to[1] - from[1] * cosine, to[2] - from[2] * cosine];
  if (Math.hypot(...tangent) < 1e-6) {
    // Antipodal points have no unique great circle. Pick a perpendicular direction.
    const [x, y, z] = from;
    tangent = Math.abs(y) < 0.9 ? [-z, 0, x] : [0, -z, y];
  }
  const length = Math.hypot(...tangent);
  const steps = 32;
  const lift = Math.min(angle * 0.28, 0.38);
  let previous: ReturnType<typeof project> | undefined;
  let arrow: { x: number; y: number; angle: number; distance: number } | undefined;
  context.beginPath();
  for (let step = 0; step <= steps; step += 1) {
    const progress = step / steps;
    const altitude = 1 + Math.sin(progress * Math.PI) * lift;
    const along = Math.cos(angle * progress) * altitude;
    const across = Math.sin(angle * progress) * altitude / length;
    const point = project([
      from[0] * along + tangent[0] * across,
      from[1] * along + tangent[1] * across,
      from[2] * along + tangent[2] * across,
    ]);
    if (point.depth < 0) {
      previous = undefined;
      continue;
    }
    if (!previous) context.moveTo(point.x, point.y);
    else {
      context.lineTo(point.x, point.y);
      const distance = Math.abs(progress - 0.69);
      const dx = point.x - previous.x;
      const dy = point.y - previous.y;
      if (Math.hypot(dx, dy) > 0.25 && (!arrow || distance < arrow.distance)) {
        arrow = { x: point.x, y: point.y, angle: Math.atan2(dy, dx), distance };
      }
    }
    previous = point;
  }
  context.stroke();
  if (!arrow) return;
  context.save();
  context.translate(arrow.x, arrow.y);
  context.rotate(arrow.angle);
  context.beginPath();
  context.moveTo(4, 0);
  context.lineTo(-4, -3.3);
  context.lineTo(-2, 0);
  context.lineTo(-4, 3.3);
  context.closePath();
  context.fill();
  context.restore();
}

function drawGlobe(canvas: HTMLCanvasElement, view: Location, directions: Vector[], visitor?: Vector) {
  const { clientWidth: width, clientHeight: height } = canvas;
  const context = canvas.getContext("2d");
  if (!context || !width || !height) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pixelWidth = Math.round(width * dpr);
  const pixelHeight = Math.round(height * dpr);
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  context.clearRect(0, 0, width, height);
  const x = width / 2;
  const y = height / 2;
  const radius = Math.min(width, height) * 0.433;
  const project = createProjector(view, x, y, radius);
  const ocean = context.createRadialGradient(x - radius * 0.33, y - radius * 0.4, 0, x, y, radius);
  ocean.addColorStop(0, "#193b59");
  ocean.addColorStop(0.78, "#10263f");
  ocean.addColorStop(1, "#0b1a2e");
  context.beginPath();
  context.arc(x, y, radius, 0, 2 * Math.PI);
  context.fillStyle = ocean;
  context.fill();
  context.strokeStyle = "#5692c4";
  context.shadowColor = "#429eef70";
  context.shadowBlur = 18;
  context.stroke();
  context.shadowBlur = 0;

  const land = context.createRadialGradient(x - radius * 0.26, y - radius * 0.33, 0, x, y, radius);
  land.addColorStop(0, "#83c9e2");
  land.addColorStop(0.75, "#4b8fac");
  land.addColorStop(1, "#315573");
  context.fillStyle = land;
  const dot = Math.max(0.7, radius / 108);
  context.beginPath();
  for (const vector of LAND) {
    const point = project(vector);
    if (point.depth <= 0.04) continue;
    const size = dot * (0.55 + 0.45 * point.depth);
    context.moveTo(point.x + size, point.y);
    context.arc(point.x, point.y, size, 0, 2 * Math.PI);
  }
  context.fill();

  if (visitor) {
    context.strokeStyle = "#56a9ff";
    context.fillStyle = "#c1e5ff";
    context.lineWidth = 1.45;
    for (const origin of directions) drawDirection(context, project, origin, visitor);
    context.lineWidth = 1;
  }
}

export function NodeGlobe({
  nodes,
  selectedRegion,
  onSelectRegion,
  realtime,
}: {
  nodes: readonly GlobeNode[];
  selectedRegion: string;
  onSelectRegion: (region: string) => void;
  realtime: boolean;
}) {
  const { groups, unmapped } = useMemo(() => groupNodes(nodes), [nodes]);
  const regionNames = useMemo(() => new Intl.DisplayNames([getLocale()], { type: "region" }), []);
  const [view, setView] = useState<{ region: string; location: Location } | null>(null);
  const [onScreen, setOnScreen] = useState(false);
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; origin: Location; moved: boolean } | null>(null);
  const { data: visitorCode } = useQuery({
    queryKey: ["globe-visitor-region"],
    queryFn: ({ signal }) => loadVisitorRegion(signal),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const visitor = useMemo(() => {
    const coordinates = visitorCode ? LOCATIONS[visitorCode] : undefined;
    if (!coordinates || !visitorCode) return undefined;
    const location: Location = [coordinates[0], coordinates[1]];
    return { code: visitorCode, location, vector: toVector(...location) };
  }, [visitorCode]);
  const regionSignature = groups.map(({ code }) => code).sort().join(",");
  const directionOrigins = useMemo(() => regionSignature.split(",").filter(Boolean).map((code) => {
    const [lon, lat] = LOCATIONS[code];
    return toVector(lon, lat);
  }), [regionSignature]);
  const selectedGroup = groups.find((group) => group.code === selectedRegion);
  const filtering = selectedRegion !== HOME_ALL_REGION;
  const visitorView: Location | undefined = visitor && [
    visitor.location[0] - 38,
    Math.max(-75, Math.min(75, visitor.location[1] + 10)),
  ];
  const [longitude, latitude] = view?.region === selectedRegion
    ? view.location
    : selectedGroup?.location ?? visitorView ?? groups[0]?.location ?? START_VIEW;
  const projectMarker = createProjector([longitude, latitude], 50, 50, 50);
  const visitorPoint = visitor ? projectMarker(visitor.vector) : undefined;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        drawGlobe(canvas, [longitude, latitude], directionOrigins, visitor?.vector);
      });
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(canvas);
    schedule();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [directionOrigins, longitude, latitude, visitor]);

  useEffect(() => {
    const card = detailsRef.current;
    if (!card) return;
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting));
    observer.observe(card);
    return () => observer.disconnect();
  }, []);

  function chooseRegion(group: RegionGroup) {
    const region = group.code === selectedRegion ? HOME_ALL_REGION : group.code;
    setView({ region, location: group.location });
    onSelectRegion(region);
  }

  function clearRegion() {
    setView({ region: HOME_ALL_REGION, location: [longitude, latitude] });
    onSelectRegion(HOME_ALL_REGION);
  }

  function startDrag(event: PointerEvent<HTMLCanvasElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    drag.current = { x: event.clientX, y: event.clientY, origin: [longitude, latitude], moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function rotate(event: PointerEvent<HTMLCanvasElement>) {
    const gesture = drag.current;
    if (!gesture || !event.isPrimary) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.moved && Math.hypot(dx, dy) < 5) return;
    gesture.moved = true;
    const [startLongitude, startLatitude] = gesture.origin;
    setView({
      region: selectedRegion,
      location: [(startLongitude - dx * 0.55) % 360, Math.max(-85, Math.min(85, startLatitude + dy * 0.55))],
    });
  }

  return (
    <details ref={detailsRef} className="node-globe" data-animating={onScreen && realtime} data-dense-markers={groups.length > 4} open>
      <summary className="node-globe-heading">
        <Globe2 size={17} aria-hidden />
        <span>{t("globe.title")}</span>
        <span className="node-globe-coverage">
          {filtering
            ? t("globe.filtered", { region: selectedGroup ? regionNames.of(selectedRegion) ?? selectedRegion : selectedRegion })
            : t("globe.coverage", { count: groups.length })}
        </span>
        <ChevronDown className="node-globe-chevron" size={16} aria-hidden />
      </summary>
      <div className="node-globe-content">
        <div className="node-globe-stage">
          <canvas
            ref={canvasRef}
            aria-hidden
            onPointerDown={startDrag}
            onPointerMove={rotate}
            onLostPointerCapture={() => { drag.current = null; }}
          />
          <div className="node-globe-marker-plane">
            {visitor && visitorPoint && visitorPoint.depth > 0.04 && (
              <span
                className="node-globe-visitor"
                style={{ left: `${visitorPoint.x}%`, top: `${visitorPoint.y}%` }}
                role="img"
                aria-label={t("globe.visitor", { region: regionNames.of(visitor.code) ?? visitor.code })}
              >
                <LocateFixed size={16} aria-hidden />
              </span>
            )}
            {groups.map((group) => {
              const point = projectMarker(group.vector);
              if (point.depth <= 0.04) return null;
              const label = regionNames.of(group.code) ?? group.code;
              const up = realtime ? pulseLevel(group.netUp) : undefined;
              const down = realtime ? pulseLevel(group.netDown) : undefined;
              return (
                <button
                  key={group.code}
                  type="button"
                  className="node-globe-map-marker"
                  style={{ left: `${point.x}%`, top: `${point.y}%` }}
                  data-region={group.code}
                  data-online={group.online > 0}
                  data-label-side={point.x < (visitorPoint?.x ?? 50) ? "left" : "right"}
                  aria-pressed={selectedRegion === group.code}
                  aria-label={label}
                  title={label}
                  onClick={() => chooseRegion(group)}
                >
                  {up && <span className="node-globe-pulse is-upload" data-level={up} aria-hidden />}
                  {down && <span className="node-globe-pulse is-download" data-level={down} aria-hidden />}
                  <span className="node-globe-map-dot" aria-hidden />
                  {group.online > 0 && (
                    <span className="node-globe-map-rates" aria-hidden>
                      <span className="is-upload">↑ {formatByteRateLabel(group.netUp)}</span>
                      <span className="is-download">↓ {formatByteRateLabel(group.netDown)}</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
        <div className="node-globe-panel">
          <div className="node-globe-panel-heading">
            <p className="node-globe-note" title={t("globe.approximate")}>{t(realtime ? "globe.liveRates" : "globe.snapshotRates")}</p>
            {filtering && <button className="node-globe-reset" type="button" onClick={clearRegion}>{t("globe.clearFilter")}</button>}
          </div>
          <ul className="node-globe-regions">
            {groups.map((group) => (
              <li key={group.code}>
                <button type="button" data-region={group.code} aria-pressed={selectedRegion === group.code} onClick={() => chooseRegion(group)}>
                  <span className="node-globe-marker" data-online={group.online > 0} aria-hidden />
                  <span className="node-globe-region-name">{regionNames.of(group.code) ?? group.code}</span>
                  <span className="node-globe-count" title={t("globe.approximate")}>
                    {t("globe.online", { online: group.online, total: group.total })}
                  </span>
                  <span className="node-globe-rates">
                    <span className="is-upload"><ArrowUp size={12} aria-hidden /><span className="sr-only">{t("traffic.upload")} </span>{formatByteRateLabel(group.netUp)}</span>
                    <span className="is-download"><ArrowDown size={12} aria-hidden /><span className="sr-only">{t("traffic.download")} </span>{formatByteRateLabel(group.netDown)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {unmapped > 0 && <p className="node-globe-note">{t("globe.unmapped", { count: unmapped })}</p>}
        </div>
      </div>
    </details>
  );
}
