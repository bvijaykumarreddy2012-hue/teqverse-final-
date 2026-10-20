import React, { useEffect, useRef, useState } from 'react';
import {
  GraduationCap,
  BookOpen,
  Award,
  Bell,
  Sparkles,
  Compass,
  Bus,
  Clock,
  Atom,
  PenTool,
  School
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

interface SchoolAnimatedBackgroundProps {
  className?: string;
}

export const SchoolAnimatedBackground: React.FC<SchoolAnimatedBackgroundProps> = ({
  className = ''
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });

  // Interactive subtle parallax effect on desktop mouse movement
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      const { innerWidth, innerHeight } = window;
      const x = (e.clientX / innerWidth - 0.5) * 20;
      const y = (e.clientY / innerHeight - 0.5) * 15;
      setMousePos({ x, y });
    };

    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, []);

  // Ambient floating academic particles canvas (golden knowledge motes & gentle cyan/sky sparkles)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', handleResize);

    // Particle definition
    interface Particle {
      x: number;
      y: number;
      size: number;
      speedY: number;
      speedX: number;
      opacity: number;
      pulseSpeed: number;
      color: string;
    }

    const particles: Particle[] = [];
    const particleCount = Math.min(45, Math.floor(width / 32));

    const darkColors = [
      'rgba(56, 189, 248, ', // Sky blue
      'rgba(245, 158, 11, ', // Amber gold
      'rgba(0, 229, 255, ', // Cyan (Teqverse brand)
      'rgba(147, 197, 253, ', // Soft blue
      'rgba(251, 191, 36, ' // Warm gold
    ];

    const lightColors = [
      'rgba(2, 132, 199, ', // Sky blue 600
      'rgba(217, 119, 6, ', // Amber 600
      'rgba(37, 99, 235, ', // Blue 600
      'rgba(13, 148, 136, ', // Teal 600
      'rgba(79, 70, 229, ' // Indigo 600
    ];

    const colors = isDark ? darkColors : lightColors;

    for (let i = 0; i < particleCount; i++) {
      particles.push({
        x: Math.random() * width,
        y: Math.random() * height,
        size: Math.random() * 2.5 + 1,
        speedY: -(Math.random() * 0.45 + 0.15),
        speedX: (Math.random() - 0.5) * 0.35,
        opacity: Math.random() * 0.45 + (isDark ? 0.2 : 0.15),
        pulseSpeed: Math.random() * 0.02 + 0.005,
        color: colors[Math.floor(Math.random() * colors.length)]
      });
    }

    const render = () => {
      ctx.clearRect(0, 0, width, height);

      particles.forEach(p => {
        p.y += p.speedY;
        p.x += p.speedX;
        p.opacity += Math.sin(Date.now() * p.pulseSpeed) * 0.006;

        // Wrap around top/sides
        if (p.y < -10) {
          p.y = height + 10;
          p.x = Math.random() * width;
        }
        if (p.x < -10) p.x = width + 10;
        if (p.x > width + 10) p.x = -10;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = `${p.color}${Math.max(0.1, Math.min(0.85, p.opacity))})`;
        ctx.shadowBlur = isDark ? 8 : 4;
        ctx.shadowColor = p.color + (isDark ? '0.6)' : '0.3)');
        ctx.fill();
      });

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', handleResize);
    };
  }, [isDark]);

  return (
    <div
      className={`absolute inset-0 pointer-events-none overflow-hidden z-0 select-none ${className}`}
      aria-hidden="true"
    >
      {/* 1. Base Academic School Campus Architecture with Ken Burns subtle animation */}
      <div
        className="absolute inset-0 transition-transform duration-1000 ease-out will-change-transform"
        style={{
          transform: `translate3d(${mousePos.x * -0.6}px, ${mousePos.y * -0.6}px, 0) scale(1.06)`
        }}
      >
        <img
          src="https://images.unsplash.com/photo-1541339907198-e08756dedf3f?auto=format&fit=crop&q=80&w=2400"
          alt="School Campus"
          className={`w-full h-full object-cover object-center filter animate-pulse ${
            isDark ? 'opacity-30 brightness-90 contrast-110' : 'opacity-10 brightness-105 contrast-125'
          }`}
          style={{ animationDuration: '14s' }}
        />
      </div>

      {/* 2. Enterprise Overlay - Adapts to Dark or Light Theme */}
      <div
        className={`absolute inset-0 transition-colors duration-200 ${
          isDark
            ? 'bg-gradient-to-r from-[#020b18]/97 via-[#031329]/92 to-[#010814]/96'
            : 'bg-gradient-to-br from-slate-50/95 via-sky-50/80 to-indigo-50/85'
        }`}
      />

      {/* 3. Soft Volumetric Light Cones (Morning Classroom Sunlight / Academy Glow) */}
      <div
        className={`absolute -top-40 left-1/4 w-[750px] h-[600px] rounded-full blur-[140px] animate-pulse ${
          isDark
            ? 'bg-gradient-to-b from-sky-500/15 via-blue-600/10 to-transparent'
            : 'bg-gradient-to-b from-sky-300/25 via-blue-200/20 to-transparent'
        }`}
        style={{ animationDuration: '8s' }}
      />
      <div
        className={`absolute bottom-0 right-1/4 w-[650px] h-[550px] rounded-full blur-[160px] ${
          isDark
            ? 'bg-gradient-to-t from-indigo-700/15 via-sky-600/10 to-transparent'
            : 'bg-gradient-to-t from-indigo-200/20 via-sky-200/15 to-transparent'
        }`}
      />
      <div
        className={`absolute top-1/3 left-10 w-[450px] h-[450px] rounded-full blur-[130px] animate-pulse ${
          isDark ? 'bg-amber-500/8' : 'bg-amber-300/15'
        }`}
        style={{ animationDuration: '10s' }}
      />

      {/* 4. Architectural School Skyline & Academy Vector Silhouette with Ticking Clock */}
      <div
        className={`absolute bottom-0 inset-x-0 h-72 transition-transform duration-500 ease-out ${
          isDark ? 'opacity-30' : 'opacity-20'
        }`}
        style={{
          transform: `translate3d(${mousePos.x * 0.4}px, 0, 0)`
        }}
      >
        <svg
          viewBox="0 0 1600 360"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-full object-cover"
          preserveAspectRatio="none"
        >
          {/* Distant school campus wing */}
          <path
            d="M 0 360 L 0 240 L 90 240 L 90 220 L 140 220 L 140 240 L 260 240 L 260 190 L 320 190 L 320 240 L 480 240 L 480 360 Z"
            fill={isDark ? '#051a38' : '#94a3b8'}
            opacity="0.5"
          />

          {/* Central School Academy Clock Tower & Main Academic Wing */}
          <g fill={isDark ? '#072348' : '#64748b'} opacity={isDark ? '0.8' : '0.65'}>
            {/* Left Wing with Classroom Windows */}
            <rect x="420" y="210" width="220" height="150" />
            <rect x="440" y="230" width="16" height="24" fill={isDark ? '#38bdf8' : '#0284c7'} opacity="0.6" />
            <rect x="470" y="230" width="16" height="24" fill={isDark ? '#38bdf8' : '#0284c7'} opacity="0.6" />
            <rect x="500" y="230" width="16" height="24" fill={isDark ? '#38bdf8' : '#0284c7'} opacity="0.6" />
            <rect x="530" y="230" width="16" height="24" fill={isDark ? '#38bdf8' : '#0284c7'} opacity="0.6" />
            <rect x="560" y="230" width="16" height="24" fill={isDark ? '#38bdf8' : '#0284c7'} opacity="0.6" />

            {/* Center School Clock Tower */}
            <rect x="640" y="110" width="130" height="250" />
            <polygon points="630,110 705,30 780,110" fill={isDark ? '#092d5c' : '#475569'} />
            <circle
              cx="705"
              cy="145"
              r="24"
              fill={isDark ? '#0e3a75' : '#f8fafc'}
              stroke={isDark ? '#38bdf8' : '#0284c7'}
              strokeWidth="2.5"
              opacity="0.9"
            />
            
            {/* Ticking Clock hands */}
            <g className="origin-[705px_145px] animate-spin" style={{ animationDuration: '60s' }}>
              <line x1="705" y1="145" x2="705" y2="128" stroke="#d97706" strokeWidth="2.5" strokeLinecap="round" />
            </g>
            <g className="origin-[705px_145px] animate-spin" style={{ animationDuration: '720s' }}>
              <line x1="705" y1="145" x2="719" y2="145" stroke="#d97706" strokeWidth="3" strokeLinecap="round" />
            </g>

            {/* Right Wing - Science & Computer Block */}
            <rect x="770" y="190" width="240" height="170" />
            {/* Library Dome */}
            <path d="M 850 190 C 850 140 930 140 930 190 Z" fill={isDark ? '#0b3469' : '#475569'} />
            <rect x="886" y="130" width="8" height="20" fill={isDark ? '#38bdf8' : '#0284c7'} />
          </g>

          {/* Foreground Campus Quad Trees and Courtyard Path */}
          <g fill={isDark ? '#04142b' : '#cbd5e1'}>
            <circle cx="210" cy="270" r="35" opacity={isDark ? '0.7' : '0.5'} />
            <circle cx="380" cy="285" r="40" opacity={isDark ? '0.7' : '0.5'} />
            <circle cx="1060" cy="275" r="45" opacity={isDark ? '0.7' : '0.5'} />
            <circle cx="1220" cy="280" r="38" opacity={isDark ? '0.7' : '0.5'} />
            <circle cx="1440" cy="270" r="50" opacity={isDark ? '0.7' : '0.5'} />
            <path d="M 0 320 Q 800 300 1600 320 L 1600 360 L 0 360 Z" fill={isDark ? '#030f21' : '#e2e8f0'} />
          </g>
        </svg>
      </div>

      {/* 5. Animated School Bus with Real-Time Transit Telemetry */}
      <div className="absolute bottom-6 left-8 lg:left-20 flex items-center gap-3 transition-transform duration-300 hover:scale-105">
        <div className="relative group">
          {/* Yellow School Bus with glowing headlights and passenger windows */}
          <div className="w-40 h-14 bg-gradient-to-r from-amber-500 via-amber-400 to-amber-500 rounded-xl shadow-xl border-2 border-amber-600/80 flex items-center justify-between px-2.5 relative backdrop-blur-sm">
            {/* Top flashing yellow amber beacons */}
            <div className="absolute -top-1.5 left-4 w-2.5 h-2.5 rounded-full bg-amber-300 animate-ping opacity-80" />
            <div
              className="absolute -top-1.5 right-4 w-2.5 h-2.5 rounded-full bg-amber-300 animate-ping opacity-80"
              style={{ animationDelay: '0.5s' }}
            />

            <div className="flex flex-col">
              <span className="text-[9px] font-black text-slate-950 font-mono tracking-tight bg-amber-300/95 px-1.5 py-0.5 rounded shadow-sm">
                SCHOOL BUS
              </span>
              <span className="text-[7.5px] font-bold text-amber-950 mt-0.5 tracking-wider font-mono">
                GPS ROUTE 04
              </span>
            </div>

            {/* Bus passenger windows with gentle classroom light */}
            <div className="flex gap-1.5">
              <div className="w-4 h-5 bg-sky-100/90 rounded-sm border border-amber-700/60 shadow-inner" />
              <div className="w-4 h-5 bg-sky-100/90 rounded-sm border border-amber-700/60 shadow-inner" />
              <div className="w-4 h-5 bg-sky-100/90 rounded-sm border border-amber-700/60 shadow-inner" />
              <div className="w-5 h-5 bg-sky-200 rounded-sm border border-amber-800 flex items-center justify-center">
                <div className="w-2.5 h-3 bg-amber-900/60 rounded-full" />
              </div>
            </div>

            {/* Front Headlight Beam */}
            <div className="absolute right-0 top-6 w-16 h-4 bg-gradient-to-r from-yellow-200/50 to-transparent blur-sm transform translate-x-14 -skew-y-3 pointer-events-none" />

            {/* Wheels */}
            <div className="absolute -bottom-2.5 left-5 w-5 h-5 rounded-full bg-slate-950 border-2 border-slate-700 flex items-center justify-center">
              <div className="w-2 h-2 rounded-full bg-slate-400 animate-spin" style={{ animationDuration: '3s' }} />
            </div>
            <div className="absolute -bottom-2.5 right-6 w-5 h-5 rounded-full bg-slate-950 border-2 border-slate-700 flex items-center justify-center">
              <div className="w-2 h-2 rounded-full bg-slate-400 animate-spin" style={{ animationDuration: '3s' }} />
            </div>
          </div>

          <div className={`flex items-center gap-1.5 text-[10.5px] font-bold mt-2 tracking-wider ${
            isDark ? 'text-emerald-400' : 'text-emerald-700'
          }`}>
            <span className={`w-2 h-2 rounded-full animate-pulse ${isDark ? 'bg-emerald-400' : 'bg-emerald-600'}`} />
            <span>Campus Transit Active • Safe Arrival Tracked</span>
          </div>
        </div>
      </div>

      {/* 6. Floating Academic Elements (Delicate CSS Animation) */}
      {/* Floating Graduation Cap */}
      <div
        className={`absolute top-24 left-1/3 transition-transform duration-1000 ease-out animate-bounce ${
          isDark ? 'text-sky-400/40' : 'text-sky-600/30'
        }`}
        style={{
          animationDuration: '6s',
          transform: `translate3d(${mousePos.x * 0.8}px, ${mousePos.y * 0.8}px, 0)`
        }}
      >
        <GraduationCap className="w-12 h-12 filter drop-shadow-[0_0_14px_rgba(56,189,248,0.35)]" />
      </div>

      {/* Floating Open Knowledge Book with gentle glow */}
      <div
        className={`absolute top-44 right-1/4 transition-transform duration-1000 ease-out animate-pulse ${
          isDark ? 'text-amber-400/40' : 'text-amber-600/35'
        }`}
        style={{
          animationDuration: '5s',
          transform: `translate3d(${mousePos.x * -0.6}px, ${mousePos.y * -0.6}px, 0)`
        }}
      >
        <BookOpen className="w-11 h-11 filter drop-shadow-[0_0_12px_rgba(245,158,11,0.3)]" />
      </div>

      {/* Floating Science Atom Orbit */}
      <div
        className={`absolute bottom-40 right-16 transition-transform duration-700 ease-out ${
          isDark ? 'text-cyan-400/35' : 'text-cyan-600/30'
        }`}
        style={{
          transform: `translate3d(${mousePos.x * 0.5}px, ${mousePos.y * 0.5}px, 0)`
        }}
      >
        <Atom className="w-14 h-14 animate-spin filter drop-shadow-[0_0_16px_rgba(0,229,255,0.25)]" style={{ animationDuration: '24s' }} />
      </div>

      {/* Floating Geometry Compass */}
      <div
        className={`absolute top-1/2 left-16 hidden lg:block ${
          isDark ? 'text-indigo-400/35' : 'text-indigo-600/30'
        }`}
        style={{
          transform: `translate3d(${mousePos.x * -0.7}px, ${mousePos.y * -0.7}px, 0)`
        }}
      >
        <Compass className="w-8 h-8 animate-pulse" style={{ animationDuration: '7s' }} />
      </div>

      {/* Floating Excellence Award Medal */}
      <div
        className={`absolute bottom-1/3 left-1/4 hidden xl:block ${
          isDark ? 'text-amber-400/30' : 'text-amber-600/25'
        }`}
        style={{
          transform: `translate3d(${mousePos.x * 0.4}px, ${mousePos.y * 0.4}px, 0)`
        }}
      >
        <Award className="w-9 h-9" />
      </div>

      {/* Floating Academic Bell */}
      <div
        className={`absolute top-32 right-12 hidden md:block ${
          isDark ? 'text-sky-400/30' : 'text-sky-600/25'
        }`}
        style={{
          transform: `translate3d(${mousePos.x * -0.5}px, ${mousePos.y * -0.5}px, 0)`
        }}
      >
        <Bell className="w-8 h-8" />
      </div>

      {/* 7. Canvas for Gentle Shimmering Particles (Knowledge Motes) */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none" />

      {/* 8. Fine Educational Grid Graph Lines */}
      <div
        className={`absolute inset-0 ${isDark ? 'opacity-[0.03]' : 'opacity-[0.04]'}`}
        style={{
          backgroundImage: `
            linear-gradient(to right, ${isDark ? '#38bdf8' : '#0284c7'} 1px, transparent 1px),
            linear-gradient(to bottom, ${isDark ? '#38bdf8' : '#0284c7'} 1px, transparent 1px)
          `,
          backgroundSize: '60px 60px'
        }}
      />
    </div>
  );
};
