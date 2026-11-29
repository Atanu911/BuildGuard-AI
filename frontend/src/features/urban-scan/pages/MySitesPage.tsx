import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useUrbanScanStore } from '../stores/urbanScanStore';
import { Map, Plus, Building2, Layers, Trash2, ChevronRight, Info, Camera } from 'lucide-react';
import type { UrbanSite } from '../types/urban.types';
import { getStaticMapUrl } from '../services/maptilerService';
import { urbanAPI } from '@/lib/api';

/** Corner-bracket card for each saved site */
function SiteCard({ site, onOpen, onDelete }: { site: UrbanSite; onOpen: () => void; onDelete: () => void }) {
  const floors = site.footprint && !Array.isArray(site.footprint)
    ? site.footprint.properties.floors ?? '?'
    : Array.isArray(site.footprint) ? site.footprint[0]?.properties.floors ?? '?' : '?';
  const area = site.footprint && !Array.isArray(site.footprint)
    ? Math.round(site.footprint.properties.area_m2 ?? 0)
    : Array.isArray(site.footprint)
      ? Math.round(site.footprint.reduce((s, f) => s + (f.properties.area_m2 ?? 0), 0))
      : '?';
  const thumbUrl = site.thumbnailDataUrl || getStaticMapUrl(site.lat, site.lng, 18, 420, 220, 'hybrid');

  return (
    <div
      className="corner-bracket group relative bg-[#0B1020] border border-[rgba(125,211,252,0.2)] rounded-sm overflow-hidden cursor-pointer hover:border-[rgba(125,211,252,0.5)] hover:shadow-[0_0_16px_rgba(125,211,252,0.2)] transition-all duration-200"
      onClick={onOpen}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && onOpen()}
    >
      {/* Thumbnail — Static Maps API aerial preview or HUD wireframe fallback */}
      <div className="relative h-36 bg-[#11152F] flex items-center justify-center overflow-hidden">
        {thumbUrl ? (
          <img
            src={thumbUrl}
            alt={site.name}
            className="w-full h-full object-cover opacity-85 group-hover:scale-105 transition-transform duration-300"
            loading="lazy"
          />
        ) : (
          <Building2 className="w-16 h-16 text-[rgba(125,211,252,0.25)]" strokeWidth={1} />
        )}
        <div
          className="absolute inset-0 opacity-30 pointer-events-none"
          style={{
            backgroundImage: 'linear-gradient(rgba(125,211,252,0.07) 1px, transparent 1px), linear-gradient(90deg, rgba(125,211,252,0.07) 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        />
        {/* Source tags */}
        <div className="absolute top-2 left-2 flex flex-wrap gap-1">
          {site.sourceTag.map((tag) => (
            <span key={tag} className="hud-badge-official">{tag}</span>
          ))}
        </div>
        {/* Delete button */}
        <button
          className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded bg-[rgba(255,77,77,0.15)] border border-[rgba(255,77,77,0.35)] text-[#FF4D4D] hover:bg-[rgba(255,77,77,0.3)]"
          onClick={(e) => { e.stopPropagation(); onDelete(); }}
          title="Delete site"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </div>

      {/* Metadata */}
      <div className="p-3 space-y-1.5">
        <p className="hud-heading text-sm truncate text-[#EAF6FF]">{site.name}</p>
        <p className="hud-label text-[10px] text-[rgba(125,211,252,0.6)] truncate">{site.address}</p>
        <div className="flex items-center gap-3 pt-1">
          <span className="flex items-center gap-1 text-[10px] text-text-muted">
            <Layers className="w-3 h-3" /> {floors} floors
          </span>
          <span className="flex items-center gap-1 text-[10px] text-text-muted">
            <Map className="w-3 h-3" /> {area !== '?' ? `${area.toLocaleString()} m²` : '—'}
          </span>
        </div>
      </div>

      {/* Open arrow */}
      <div className="absolute bottom-3 right-3 opacity-0 group-hover:opacity-100 transition-opacity text-[#7DD3FC]">
        <ChevronRight className="w-4 h-4" />
      </div>
    </div>
  );
}

const MySitesPage: React.FC = () => {
  const { sites, setSites, deleteSite, setActiveSite } = useUrbanScanStore();
  const navigate = useNavigate();

  // Sync persisted sites from FastAPI backend (/api/urban/sites) when authenticated
  useEffect(() => {
    const token = localStorage.getItem('buildguard_token');
    if (!token) return;
    urbanAPI.listSites()
      .then((res) => {
        if (!Array.isArray(res.data)) return;
        const mapped: UrbanSite[] = res.data.map((r: any) => {
          let parsedFp = {};
          try { parsedFp = JSON.parse(r.footprint_json || '{}'); } catch { parsedFp = {}; }
          return {
            id: r.id,
            name: r.name,
            address: r.address || '',
            lat: r.lat,
            lng: r.lng,
            footprint: parsedFp as any,
            roofType: (r.roof_type as any) || 'flat',
            floorHeightM: r.floor_height_m ?? 3,
            createdAt: r.created_at,
            updatedAt: r.updated_at,
            sourceTag: r.source_tags ? String(r.source_tags).split(',').filter(Boolean) : ['OSM'],
            buildingType: r.building_type ?? 'yes',
          };
        });
        if (mapped.length > 0) {
          // Merge backend sites with any local-only sites not yet synced
          const backendIds = new Set(mapped.map((m) => m.id));
          const localOnly = sites.filter((s) => !backendIds.has(s.id) && s.id.startsWith('site-'));
          setSites([...mapped, ...localOnly]);
        }
      })
      .catch(() => {});
  }, []);

  const handleOpen = (site: UrbanSite) => {
    setActiveSite(site.id);
    navigate(`/urban-scan/site/${site.id}`);
  };

  const handleDelete = (id: string) => {
    deleteSite(id);
    if (localStorage.getItem('buildguard_token')) {
      urbanAPI.deleteSite(id).catch(() => {});
    }
  };

  return (
    <div className="min-h-full bg-bg-primary hud-grid-bg dark:bg-[#050509] p-4 sm:p-6">
      {/* Header bar */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <div className="flex items-center gap-2 mb-0.5">
            <span className="w-2 h-2 rounded-full bg-[#7DD3FC] animate-neon-pulse" />
            <span className="hud-label text-[#7DD3FC]">URBAN//SCAN 3D</span>
            <span className="text-[10px] text-text-muted ml-2 uppercase tracking-widest">Control Panel</span>
          </div>
          <h1 className="hud-heading text-xl text-text-primary">
            MY SITES
            {sites.length > 0 && (
              <span className="ml-3 text-[#7DD3FC]">· {sites.length}</span>
            )}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            className="hud-btn hud-btn-blue flex items-center gap-2 px-3 py-2 text-xs"
            onClick={() => navigate('/urban-scan/camera')}
          >
            <Camera className="w-3.5 h-3.5" />
            LIVE CAMERA SCAN
          </button>
          <button
            className="hud-btn flex items-center gap-2 px-4 py-2 text-sm"
            onClick={() => navigate('/urban-scan/add')}
          >
            <Plus className="w-3.5 h-3.5" />
            ADD SITE
          </button>
        </div>
      </div>

      {/* Sites grid */}
      {sites.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <div className="relative mb-6">
            <div className="w-20 h-20 rounded-sm bg-[#0B1020] border border-[rgba(125,211,252,0.2)] flex items-center justify-center">
              <Map className="w-10 h-10 text-[rgba(125,211,252,0.4)]" strokeWidth={1} />
            </div>
            <div className="absolute -top-1 -left-1 w-3 h-3 border-t border-l border-[rgba(125,211,252,0.6)]" />
            <div className="absolute -bottom-1 -right-1 w-3 h-3 border-b border-r border-[rgba(125,211,252,0.6)]" />
          </div>
          <p className="hud-heading text-lg text-text-primary mb-2">NO SITES SCANNED</p>
          <p className="text-xs text-text-muted max-w-xs mb-6">
            Pick any building on Earth from a satellite map and rebuild it in 3D within seconds.
          </p>
          {/* Honesty note */}
          <div className="flex items-start gap-2 max-w-sm text-left p-3 rounded-sm bg-[rgba(79,195,247,0.06)] border border-[rgba(79,195,247,0.2)]">
            <Info className="w-4 h-4 text-[#48C7F2] shrink-0 mt-0.5" />
            <div>
              <p className="text-[10px] font-semibold text-[#48C7F2] uppercase tracking-wider mb-0.5">Official Data vs Estimates</p>
              <p className="text-[10px] text-text-muted leading-relaxed">
                Building footprints, areas and floor counts are from <strong className="text-[#48C7F2]">OSM / Cadastre</strong> official data.
                Occupancy, interiors, solar and evacuation are <strong className="text-[#F5A623]">AI estimates</strong> — always labeled.
              </p>
            </div>
          </div>
          <button
            className="hud-btn mt-6 px-6 py-2.5 text-sm"
            onClick={() => navigate('/urban-scan/add')}
          >
            <Plus className="w-4 h-4" />
            SCAN YOUR FIRST BUILDING
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {sites.map((site) => (
            <SiteCard
              key={site.id}
              site={site}
              onOpen={() => handleOpen(site)}
              onDelete={() => handleDelete(site.id)}
            />
          ))}
          {/* Add new tile */}
          <button
            className="corner-bracket flex flex-col items-center justify-center h-full min-h-[200px] bg-[#0B1020] border border-dashed border-[rgba(125,211,252,0.2)] rounded-sm hover:border-[rgba(125,211,252,0.5)] hover:bg-[rgba(125,211,252,0.03)] transition-all text-[rgba(125,211,252,0.5)] hover:text-[#7DD3FC] group"
            onClick={() => navigate('/urban-scan/add')}
          >
            <Plus className="w-8 h-8 mb-2 group-hover:scale-110 transition-transform" />
            <span className="hud-label text-[10px]">ADD SITE</span>
          </button>
        </div>
      )}
    </div>
  );
};

export default MySitesPage;
