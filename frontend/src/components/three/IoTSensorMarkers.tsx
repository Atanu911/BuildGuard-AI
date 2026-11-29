import React, { useState } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import { Activity, Thermometer, Wind, Compass, AlertOctagon, BatteryCharging } from 'lucide-react';

export interface SensorPinData {
  id: number;
  sensor_code: string;
  sensor_type: string;
  name: string;
  location_desc: string;
  floor_number: number;
  position: { x: number; y: number; z: number };
  status: string;
  battery_level: number;
  latest_reading?: {
    primary_value: number;
    secondary_value?: number;
    alert_level: string;
    raw_data?: any;
  } | null;
}

interface IoTSensorMarkersProps {
  sensors: SensorPinData[];
  selectedFloor?: number | null;
  onSelectSensor?: (sensor: SensorPinData) => void;
}

export const IoTSensorMarkers: React.FC<IoTSensorMarkersProps> = ({
  sensors,
  selectedFloor = null,
  onSelectSensor,
}) => {
  const [hoveredId, setHoveredId] = useState<number | null>(null);

  const getSensorColor = (sensor: SensorPinData) => {
    if (sensor.status === 'critical') return '#EF4444';
    if (sensor.status === 'warning') return '#FACC15';
    return '#22C55E';
  };

  const getSensorIcon = (type: string) => {
    switch (type) {
      case 'concrete_maturity':
        return <Thermometer className="w-3 h-3 text-[#22C55E]" />;
      case 'anemometer':
        return <Wind className="w-3 h-3 text-[#0EA5E9]" />;
      case 'tiltmeter':
        return <Compass className="w-3 h-3 text-[#EAB308]" />;
      case 'vibration':
        return <Activity className="w-3 h-3 text-[#A855F7]" />;
      default:
        return <AlertOctagon className="w-3 h-3 text-[#22D3EE]" />;
    }
  };

  return (
    <group>
      {sensors.map((s) => {
        if (selectedFloor !== null && s.floor_number !== selectedFloor) {
          return null;
        }

        const color = getSensorColor(s);
        const isHovered = hoveredId === s.id;
        const pos: [number, number, number] = [s.position.x, s.position.y - 5.0 + 0.5, s.position.z];

        const primaryUnit =
          s.sensor_type === 'concrete_maturity'
            ? 'MPa'
            : s.sensor_type === 'anemometer'
            ? 'km/h'
            : s.sensor_type === 'tiltmeter'
            ? '°'
            : s.sensor_type === 'vibration'
            ? 'mm/s'
            : 'mm';

        return (
          <group
            key={s.id}
            position={pos}
            onPointerOver={(e) => {
              e.stopPropagation();
              setHoveredId(s.id);
            }}
            onPointerOut={() => setHoveredId(null)}
            onClick={(e) => {
              e.stopPropagation();
              onSelectSensor?.(s);
            }}
          >
            {/* Glowing Beacon Core */}
            <mesh>
              <sphereGeometry args={[0.22, 16, 16]} />
              <meshBasicMaterial color={color} />
            </mesh>

            {/* Pulsing Safety Ring */}
            <mesh>
              <ringGeometry args={[0.26, 0.38, 24]} />
              <meshBasicMaterial color={color} side={THREE.DoubleSide} transparent opacity={0.5} />
            </mesh>

            <pointLight color={color} intensity={1.8} distance={3.5} />

            {/* Interactive 3D Telemetry HUD Card on Hover or Permanent */}
            {isHovered && (
              <Html distanceFactor={12} position={[0, 0.6, 0]} center>
                <div className="bg-[#0B1220]/95 backdrop-blur-md border border-white/20 rounded-xl p-3 shadow-2xl w-56 text-left select-none pointer-events-none">
                  <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/10">
                    <div className="flex items-center gap-1.5">
                      {getSensorIcon(s.sensor_type)}
                      <span className="font-mono text-[11px] font-bold text-white truncate">
                        {s.sensor_code}
                      </span>
                    </div>
                    <span
                      className="text-[9px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider"
                      style={{
                        backgroundColor: `${color}20`,
                        color: color,
                        border: `1px solid ${color}40`,
                      }}
                    >
                      {s.status}
                    </span>
                  </div>

                  <p className="text-[10px] text-slate-300 font-medium mt-1 truncate">
                    {s.name}
                  </p>
                  <p className="text-[9px] text-slate-400 truncate">
                    Floor {s.floor_number} · {s.location_desc}
                  </p>

                  {s.latest_reading && (
                    <div className="mt-2 pt-2 border-t border-white/10 flex items-center justify-between">
                      <div>
                        <span className="text-[9px] text-slate-400 uppercase tracking-wider block">
                          Live Telemetry
                        </span>
                        <span className="text-sm font-bold font-mono text-white">
                          {s.latest_reading.primary_value.toFixed(1)} {primaryUnit}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[9px] text-slate-400 block flex items-center gap-1 justify-end">
                          <BatteryCharging className="w-2.5 h-2.5 text-[#22C55E]" />
                          {s.battery_level.toFixed(0)}%
                        </span>
                        <span className="text-[9px] font-mono text-[#22D3EE]">
                          Active 24/7
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </Html>
            )}
          </group>
        );
      })}
    </group>
  );
};

export default IoTSensorMarkers;
