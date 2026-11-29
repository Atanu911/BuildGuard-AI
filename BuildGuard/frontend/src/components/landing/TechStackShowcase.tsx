import React from 'react';

interface TechItem {
  name: string;
  category: string;
  color: string;
  icon?: React.ReactNode;
  description: string;
}

const TECH_STACK: TechItem[] = [
  {
    name: 'React 18',
    category: 'Frontend',
    color: '#61DAFB',
    description: 'Modern UI with concurrent features',
  },
  {
    name: 'TypeScript',
    category: 'Language',
    color: '#3178C6',
    description: 'Type-safe development',
  },
  {
    name: 'Three.js',
    category: '3D Graphics',
    color: '#000000',
    description: 'WebGL 3D rendering engine',
  },
  {
    name: 'React Three Fiber',
    category: '3D Graphics',
    color: '#E91E63',
    description: 'React renderer for Three.js',
  },
  {
    name: 'Tailwind CSS',
    category: 'Styling',
    color: '#06B6D4',
    description: 'Utility-first CSS framework',
  },
  {
    name: 'FastAPI',
    category: 'Backend',
    color: '#009688',
    description: 'High-performance Python API',
  },
  {
    name: 'PostgreSQL',
    category: 'Database',
    color: '#4169E1',
    description: 'Advanced relational database',
  },
  {
    name: 'PostGIS',
    category: 'Database',
    color: '#336791',
    description: 'Spatial database extender',
  },
  {
    name: 'Open3D',
    category: '3D Processing',
    color: '#FF6B35',
    description: '3D data processing library',
  },
  {
    name: 'IfcOpenShell',
    category: 'BIM',
    color: '#F2A900',
    description: 'IFC parsing & manipulation',
  },
  {
    name: 'COLMAP',
    category: 'Photogrammetry',
    color: '#E74C3C',
    description: 'Structure-from-Motion pipeline',
  },
  {
    name: 'PyTorch',
    category: 'AI/ML',
    color: '#EE4C2C',
    description: 'Deep learning framework',
  },
  {
    name: 'YOLOv8',
    category: 'Computer Vision',
    color: '#00D4AA',
    description: 'Real-time object detection',
  },
  {
    name: 'Redis',
    category: 'Infrastructure',
    color: '#DC382D',
    description: 'In-memory data store',
  },
  {
    name: 'Celery',
    category: 'Background Jobs',
    color: '#37814A',
    description: 'Distributed task queue',
  },
  {
    name: 'Docker',
    category: 'Deployment',
    color: '#2496ED',
    description: 'Container platform',
  },
];

const CATEGORY_COLORS: Record<string, string> = {
  Frontend: '#61DAFB',
  Language: '#3178C6',
  '3D Graphics': '#E91E63',
  Styling: '#06B6D4',
  Backend: '#009688',
  Database: '#4169E1',
  '3D Processing': '#FF6B35',
  BIM: '#F2A900',
  Photogrammetry: '#E74C3C',
  'AI/ML': '#EE4C2C',
  'Computer Vision': '#00D4AA',
  Infrastructure: '#DC382D',
  'Background Jobs': '#37814A',
  Deployment: '#2496ED',
};

export default function TechStackShowcase() {
  const categories = [...new Set(TECH_STACK.map(t => t.category))];

  return (
    <section className="py-20 lg:py-28 relative overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-br from-accent-cyan/5 via-transparent to-accent-purple/5" />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 relative">
        <div className="text-center mb-16 animate-in">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent-cyan/10 border border-accent-cyan/30 text-accent-cyan text-xs font-mono font-semibold mb-4">
            Technology Stack
          </span>
          <h2 className="font-display font-bold text-4xl sm:text-5xl text-text-primary mb-4">
            Built on <span className="text-gradient">Industry-Standard</span> Technologies
          </h2>
          <p className="text-lg text-text-secondary max-w-2xl mx-auto">
            Carefully selected open-source and enterprise-grade tools for reliability, performance, and scalability.
          </p>
        </div>

        <div className="space-y-12">
          {categories.map((category, catIndex) => (
            <div key={category} className="animate-in" style={{ animationDelay: `${catIndex * 0.08}s` }}>
              <div className="flex items-center gap-3 mb-6">
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center"
                  style={{ background: `linear-gradient(135deg, ${CATEGORY_COLORS[category]}20, ${CATEGORY_COLORS[category]}05)`, border: `1px solid ${CATEGORY_COLORS[category]}30` }}
                >
                  <span className="font-mono font-bold text-sm" style={{ color: CATEGORY_COLORS[category] }}>
                    {category.charAt(0)}
                  </span>
                </div>
                <div>
                  <h3 className="font-display font-semibold text-lg text-text-primary">{category}</h3>
                  <p className="text-xs text-text-muted mt-0.5">
                    {TECH_STACK.filter(t => t.category === category).length} technologies
                  </p>
                </div>
                <div className="flex-1 h-px bg-gradient-to-r" style={{ background: `linear-gradient(to right, ${CATEGORY_COLORS[category]}40, transparent)` }} />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                {TECH_STACK.filter(t => t.category === category).map((tech, techIndex) => (
                  <div
                    key={tech.name}
                    className="surface-card-hover p-4 group relative overflow-hidden animate-in"
                    style={{ animationDelay: `${techIndex * 0.04}s` }}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 transition-all duration-300 group-hover:scale-110"
                        style={{ background: `linear-gradient(135deg, ${tech.color}20, ${tech.color}05)`, border: `1px solid ${tech.color}30` }}
                      >
                        <span className="font-mono font-bold text-xs" style={{ color: tech.color }}>
                          {tech.name.split(' ').map(w => w[0]).join('')}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <h4 className="font-medium text-sm text-text-primary group-hover:text-accent-cyan transition-colors">
                          {tech.name}
                        </h4>
                        <p className="text-xs text-text-muted mt-0.5 truncate">
                          {tech.description}
                        </p>
                      </div>
                    </div>
                    <div
                      className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                      style={{ background: `linear-gradient(135deg, ${tech.color}10, transparent)` }}
                    />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}