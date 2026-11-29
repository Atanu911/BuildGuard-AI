import React, { Component, ErrorInfo, ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Canvas, useFrame } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { LucideIcon } from 'lucide-react';

interface FeatureCardProps {
  title: string;
  description: string;
  icon: LucideIcon;
  iconColor: string;
  modelType?: 'bim' | 'scan' | 'comparison' | 'analysis' | 'report' | 'ai';
  href?: string;
  index?: number;
}

class MiniCanvasErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('FeatureCard 3D preview error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

function FeatureModelContent({ type }: { type: FeatureCardProps['modelType'] }) {
  const groupRef = useRef<THREE.Group>(null);

  const scanPoints = useMemo(() => {
    const count = 800;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = 1.5 + Math.random() * 1;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = (Math.random() - 0.5) * 4 + 2;
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      colors[i * 3] = 0.13;
      colors[i * 3 + 1] = 0.78;
      colors[i * 3 + 2] = 0.85;
    }
    return { positions, colors };
  }, []);

  const comparisonPoints = useMemo(() => {
    const count = 500;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = 1.2 + Math.random() * 0.6;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = (Math.random() - 0.5) * 3.5 + 1.75;
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      colors[i * 3] = 1;
      colors[i * 3 + 1] = 0.94;
      colors[i * 3 + 2] = 0.09;
    }
    return { positions, colors };
  }, []);

  useFrame(({ clock }) => {
    if (!groupRef.current) return;
    const elapsed = clock.getElapsedTime();
    groupRef.current.rotation.y = elapsed * 0.15;

    groupRef.current.children.forEach((child, idx) => {
      if (child.userData.animate) {
        child.rotation.y = elapsed * (0.3 + idx * 0.1);
        child.rotation.x = Math.sin(elapsed + idx) * 0.1;
      }
    });
  });

  switch (type) {
    case 'bim':
      return (
        <group ref={groupRef} position={[0, -1.6, 0]}>
          <mesh userData={{ animate: true }} position={[0, 2, 0]}>
            <boxGeometry args={[3, 4, 2.5]} />
            <meshBasicMaterial color={0x21C8D8} wireframe transparent opacity={0.3} />
          </mesh>
          {[0, 1, 2, 3].map((i) => (
            <mesh
              key={i}
              userData={{ animate: true }}
              position={[i % 2 === 0 ? -1.4 : 1.4, 2, i < 2 ? -1.15 : 1.15]}
            >
              <cylinderGeometry args={[0.12, 0.12, 4, 6]} />
              <meshStandardMaterial color={0x6577FF} emissive={0x21C8D8} emissiveIntensity={0.2} />
            </mesh>
          ))}
          {[1, 2, 3].map((f) => (
            <mesh key={f} position={[0, f * 1.3 - 0.5, 0]}>
              <boxGeometry args={[3.2, 0.15, 2.7]} />
              <meshBasicMaterial color={0x21C8D8} transparent opacity={0.2} wireframe />
            </mesh>
          ))}
        </group>
      );
    case 'scan':
      return (
        <group ref={groupRef} position={[0, -1.8, 0]}>
          <points userData={{ animate: true }}>
            <bufferGeometry>
              <bufferAttribute attach="attributes-position" args={[scanPoints.positions, 3]} />
              <bufferAttribute attach="attributes-color" args={[scanPoints.colors, 3]} />
            </bufferGeometry>
            <pointsMaterial size={0.08} vertexColors sizeAttenuation transparent opacity={0.85} />
          </points>
        </group>
      );
    case 'comparison':
      return (
        <group ref={groupRef} position={[0, -1.6, 0]}>
          <group position={[-1.5, 0, 0]}>
            <mesh position={[0, 1.75, 0]}>
              <boxGeometry args={[2.2, 3.2, 1.8]} />
              <meshBasicMaterial color={0x21C8D8} wireframe transparent opacity={0.45} />
            </mesh>
          </group>
          <group position={[1.5, 0, 0]}>
            <points>
              <bufferGeometry>
                <bufferAttribute attach="attributes-position" args={[comparisonPoints.positions, 3]} />
                <bufferAttribute attach="attributes-color" args={[comparisonPoints.colors, 3]} />
              </bufferGeometry>
              <pointsMaterial size={0.07} vertexColors sizeAttenuation transparent opacity={0.75} />
            </points>
          </group>
          <Html
            position={[0, 3.6, 0]}
            center
            style={{
              pointerEvents: 'none',
              fontSize: '10px',
              fontWeight: 600,
              color: '#F5B942',
              textShadow: '0 0 8px #F5B942',
              fontFamily: 'JetBrains Mono, monospace',
              whiteSpace: 'nowrap',
            }}
          >
            24mm
          </Html>
        </group>
      );
    case 'analysis':
      return (
        <group ref={groupRef} position={[0, -1.5, 0]}>
          <mesh userData={{ animate: true }} position={[0, 1.75, 0]} rotation={[0, Math.PI / 6, 0]}>
            <coneGeometry args={[1.5, 3.2, 6]} />
            <meshBasicMaterial color={0xF05252} wireframe transparent opacity={0.45} />
          </mesh>
        </group>
      );
    case 'report':
      return (
        <group ref={groupRef} position={[0, -1.4, 0]}>
          <mesh position={[0, 1.6, 0]}>
            <planeGeometry args={[2.2, 3.0]} />
            <meshStandardMaterial
              color={0x162338}
              metalness={0.1}
              roughness={0.3}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      );
    case 'ai':
      return (
        <group ref={groupRef} position={[0, -1.4, 0]}>
          <mesh userData={{ animate: true }} position={[0, 1.5, 0]}>
            <octahedronGeometry args={[1.2, 0]} />
            <meshBasicMaterial color={0x8B5CF6} wireframe transparent opacity={0.5} />
          </mesh>
          <mesh userData={{ animate: true }} position={[0, 1.5, 0]}>
            <octahedronGeometry args={[1.8, 0]} />
            <meshBasicMaterial color={0x6577FF} wireframe transparent opacity={0.2} />
          </mesh>
        </group>
      );
    default:
      return <group ref={groupRef} />;
  }
}

function FeatureModel({ type }: { type: FeatureCardProps['modelType'] }) {
  return (
    <MiniCanvasErrorBoundary>
      <Canvas
        camera={{ position: [0, 1.5, 7.5], fov: 35 }}
        style={{ width: '100%', height: '100%', display: 'block' }}
        gl={{ antialias: true, alpha: true }}
      >
        <ambientLight intensity={0.8} color="#40E0FF" />
        <directionalLight position={[5, 10, 5]} intensity={1.2} color="#ffffff" />
        <directionalLight position={[-5, 5, -5]} intensity={0.5} color="#6577FF" />
        <FeatureModelContent type={type} />
        <OrbitControls
          enablePan={false}
          enableZoom={false}
          enableRotate={false}
          autoRotate
          autoRotateSpeed={0.5}
        />
      </Canvas>
    </MiniCanvasErrorBoundary>
  );
}

export default function FeatureCard({
  title,
  description,
  icon: Icon,
  iconColor,
  modelType = 'bim',
  href,
  index = 0,
}: FeatureCardProps) {
  const [hovered, setHovered] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setLoaded(true), 100 + index * 80);
    return () => clearTimeout(timer);
  }, [index]);

  const exploreContent = (
    <>
      <span>Explore</span>
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M5 12h14M12 5l7 7-7 7" />
      </svg>
    </>
  );

  return (
    <article
      className={`group relative glass-card p-6 h-full flex flex-col transition-all duration-500 ${
        hovered ? 'scale-[1.02] shadow-elevated' : ''
      }`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        opacity: loaded ? 1 : 0,
        transform: loaded ? 'translateY(0)' : 'translateY(20px)',
        transition:
          'opacity 0.6s cubic-bezier(0.16, 1, 0.3, 1), transform 0.6s cubic-bezier(0.16, 1, 0.3, 1)',
      }}
    >
      <div className="flex items-start justify-between gap-4 mb-4">
        <div
          className="flex items-center justify-center w-12 h-12 rounded-xl flex-shrink-0 transition-all duration-300 group-hover:scale-110"
          style={{
            background: `linear-gradient(135deg, ${iconColor}20, ${iconColor}10)`,
            border: `1px solid ${iconColor}40`,
          }}
        >
          <Icon className="w-6 h-6" style={{ color: iconColor }} strokeWidth={1.5} />
        </div>
        {modelType && (
          <div className="relative w-20 h-20 flex-shrink-0 transition-opacity duration-300 group-hover:opacity-100 opacity-0">
            {hovered && <FeatureModel type={modelType} />}
          </div>
        )}
      </div>

      <div className="flex-1 flex flex-col">
        <h3 className="font-display font-semibold text-lg text-text-primary mb-2">{title}</h3>
        <p className="text-sm text-text-secondary leading-relaxed flex-1">{description}</p>
      </div>

      {href &&
        (href.startsWith('/') ? (
          <Link
            to={href}
            className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-accent-cyan hover:text-accent-blue transition-colors group-hover:gap-3"
          >
            {exploreContent}
          </Link>
        ) : (
          <a
            href={href}
            className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-accent-cyan hover:text-accent-blue transition-colors group-hover:gap-3"
          >
            {exploreContent}
          </a>
        ))}

      <div
        className="absolute inset-0 rounded-2xl pointer-events-none transition-opacity duration-300"
        style={{
          opacity: hovered ? 1 : 0,
          background: `linear-gradient(135deg, ${iconColor}10, transparent 60%)`,
        }}
      />
    </article>
  );
}
