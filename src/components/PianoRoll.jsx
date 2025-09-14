import React, { useRef, useEffect, useState } from 'react';

// Lightweight read-only piano roll with timeline/playhead
export default function PianoRoll({ section = 'chords', chords = [], bass = [], melody = [], bpm = 120, isPlaying = false, editable = true, onChange }) {
  const canvasRef = useRef(null);
  const rafRef = useRef(null);
  const stateRef = useRef({ width: 0, height: 0, data: [], rects: [], dragging: null });
  const [zoom, setZoom] = useState(1);

  const noteToMidi = (note) => {
    const noteMap = { C:0,'C#':1,Db:1, D:2,'D#':3,Eb:3, E:4, F:5,'F#':6,Gb:6, G:7,'G#':8,Ab:8, A:9,'A#':10,Bb:10, B:11 };
    const m = /^([A-G](?:#|b)?)(-?\d+)$/.exec(String(note||''));
    if (!m) return 60;
    const n = noteMap[m[1]] ?? 0; const o = parseInt(m[2], 10);
    return n + (o+1)*12;
  };

  const gatherNotes = () => {
    if (section === 'chords') {
      const out = [];
      (chords||[]).forEach((ch, ci) => {
        const start = ch.start||0; const duration = ch.duration||1.0; const vel = (ch.velocity||80)/127;
        (ch.notes||[]).forEach(n => {
          out.push({ midi: noteToMidi(n), start, duration, velocity: vel, chordIndex: ci });
        });
      });
      return out;
    }
    const src = section==='bass' ? (bass||[]) : (melody||[]);
    return src.map((n, i) => ({ idx: i, midi: noteToMidi(n.note||'C4'), start: n.start||0, duration: n.duration||0.5, velocity: (n.velocity||80)/127 }));
  };

  const midiToName = (midi) => {
    const names = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
    const note = names[((midi % 12) + 12) % 12];
    const octave = Math.floor(midi/12) - 1;
    return `${note}${octave}`;
  };

  const triadFromMidi = (midi) => {
    // simple major triad for visualization/editing
    return [midi, midi + 4, midi + 7].map(midiToName);
  };

  useEffect(() => {
    const canvas = canvasRef.current; if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let width = canvas.clientWidth, height = canvas.clientHeight;
    canvas.width = width * (window.devicePixelRatio||1);
    canvas.height = height * (window.devicePixelRatio||1);
    ctx.scale(window.devicePixelRatio||1, window.devicePixelRatio||1);

    const data = gatherNotes();
    const totalFull = data.reduce((m,n)=>Math.max(m, n.start + n.duration), 4);
    const total = Math.max(1, totalFull / Math.max(1, zoom));
    const minMidi = Math.min(36, ...data.map(n=>n.midi));
    const maxMidi = Math.max(84, ...data.map(n=>n.midi));

    const timeToX = (t)=> (t/total) * (width-40) + 20;
    const midiToY = (m)=> {
      const range = (maxMidi - minMidi) || 1;
      const y = height - 20 - ((m - minMidi)/range) * (height-40);
      return y;
    };

    // background
    ctx.clearRect(0,0,width,height);
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    ctx.fillRect(0,0,width,height);

    // grid
    const bars = Math.max(4, Math.ceil(total));
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    for (let b=0;b<=bars;b++) {
      const x = timeToX(b);
      ctx.beginPath(); ctx.moveTo(x,10); ctx.lineTo(x,height-10); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.font = '10px system-ui'; ctx.fillText(`${b}`, x+3, 12);
    }

    // notes
    const rects = [];
    data.forEach(n => {
      const x = timeToX(n.start);
      const w = Math.max(4, timeToX(n.start+n.duration) - x);
      const y = midiToY(n.midi);
      const h = Math.max(8, (height-40)/24);
      const rect = { x, y: y-h/2, w, h, meta: n };
      rects.push(rect);
      ctx.fillStyle = section==='chords' ? 'rgba(255,100,100,0.8)' : (section==='bass' ? 'rgba(100,180,255,0.85)' : 'rgba(255,160,80,0.9)');
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      // resize handle
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(rect.x + rect.w - 4, rect.y, 4, rect.h);
    });

    // y -> midi converter for vertical editing
    const yToMidi = (y)=>{
      const range = (maxMidi - minMidi) || 1;
      const norm = 1 - ((y - 20) / (height - 40));
      const val = minMidi + norm * range;
      return Math.round(val);
    };
    stateRef.current = { width, height, data, rects, dragging: null, timeToX, midiToY, yToMidi, xToTime: (x)=> total*((x-20)/(width-40)), total };

    // playhead animation
    const spb = 60/Math.max(1,bpm);
    const pxPerSec = (width-40)/total; // since total seconds ~= beats
    let startTs = null;

    const drawPlayhead = (ts)=>{
      if (!isPlaying) return;
      if (startTs===null) startTs = ts;
      const elapsed = (ts-startTs)/1000; // s
      const x = 20 + elapsed * pxPerSec;
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath(); ctx.moveTo(x,8); ctx.lineTo(x,height-8); ctx.stroke();
      ctx.restore();
      if (x < width-20) rafRef.current = requestAnimationFrame(drawPlayhead);
    };

    if (isPlaying) rafRef.current = requestAnimationFrame(drawPlayhead);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [section, chords, bass, melody, bpm, isPlaying, zoom]);

  // Editing: drag/resize horizontally (snap to 1/16th); commit via onChange
  useEffect(() => {
    if (!editable) return;
    const canvas = canvasRef.current; if (!canvas) return;
    const getPos = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const snap = (t)=>{
      const sixteenth = (60/Math.max(1,bpm))/4; // 1/16 note in seconds
      return Math.max(0, Math.round(t/sixteenth)*sixteenth);
    };

    const onDown = (e)=>{
      const st = stateRef.current; const p = getPos(e);
      // pick rect
      const hit = st.rects.find(r => p.x>=r.x && p.x<=r.x+r.w && p.y>=r.y && p.y<=r.y+r.h);
      const clickTime = snap(Math.max(0, st.xToTime(p.x)));
      const clickMidi = st.yToMidi ? st.yToMidi(p.y) : 60;
      // If not on a note, left-click adds a note/chord at cursor
      if (!hit) {
        if (e.button === 0 && typeof onChange === 'function') {
          if (section === 'chords') {
            const newChord = {
              id: Date.now().toString(),
              name: midiToName(clickMidi).replace(/\d+$/, ''),
              notes: triadFromMidi(clickMidi),
              start: clickTime,
              duration: 1.0,
              velocity: 80
            };
            const updated = [...(chords||[]), newChord].sort((a,b)=> (a.start||0) - (b.start||0));
            onChange('chords', updated);
          } else {
            const newNote = { note: midiToName(clickMidi), start: clickTime, duration: 0.5, velocity: 90 };
            const src = section==='bass' ? (bass||[]) : (melody||[]);
            const updated = [...src, newNote].sort((a,b)=> (a.start||0) - (b.start||0));
            onChange(section, updated);
          }
        }
        return;
      }
      const mode = (p.x > hit.x + hit.w - 6) ? 'resize' : 'drag';
      st.dragging = { hit, mode, startX: p.x, startY: p.y, startTime: hit.meta.start, startDur: hit.meta.duration, startMidi: hit.meta.midi, lastY: p.y };
    };
    const onMove = (e)=>{
      const st = stateRef.current; if (!st.dragging) return;
      const p = getPos(e);
      st.dragging.lastY = p.y;
      const dt = st.xToTime(p.x) - st.xToTime(st.dragging.startX);
      if (st.dragging.mode === 'drag') {
        st.dragging.hit.meta.start = snap(Math.max(0, st.dragging.startTime + dt));
        // for bass/melody we don't update midi live (commit on mouseup),
        // but we record lastY to compute transpose; chords transpose whole group on commit
      } else {
        st.dragging.hit.meta.duration = Math.max(0.05, snap(st.dragging.startDur + dt));
      }
      // redraw by triggering effect: manually call draw by updating deps? Simpler: force recreate by calling effect function
      // We can simulate by updating isPlaying dependency (no); instead just request a redraw by calling the effect body:
      // Easiest: schedule a micro task to call the same draw routine by updating a dummy transform: skip for brevity.
      // Clear and draw minimal overlay for performance not critical here.
      // Let the parent re-render on mouseup commit.
    };
    const onUp = ()=>{
      const st = stateRef.current; if (!st.dragging) return;
      const info = st.dragging; st.dragging = null;
      if (typeof onChange !== 'function') return;
      // Build updated arrays per section
      if (section === 'chords') {
        // transpose whole chord by semitone delta if vertical drag occurred
        const delta = st.yToMidi && info ? (st.yToMidi(info.lastY) - (info.startMidi ?? st.yToMidi(info.startY))) : 0;
        const updated = (chords||[]).map((ch, i) => {
          const metas = st.data.filter(n => n.chordIndex === i);
          if (!metas.length) return ch;
          const first = metas[0];
          const newNotes = (ch.notes||[]).map(nn => midiToName(noteToMidi(nn) + (i === (info?.hit?.meta?.chordIndex ?? -1) ? delta : 0)));
          return { ...ch, start: first.start, duration: first.duration, notes: newNotes };
        });
        onChange('chords', updated);
      } else {
        const src = section==='bass' ? (bass||[]) : (melody||[]);
        const updated = src.map((n, i) => {
          const meta = st.data.find(d => d.idx === i);
          if (!meta) return n;
          // apply vertical transpose from drag
          const baseMidi = info && i === (info.hit?.meta?.idx ?? -999) ? st.yToMidi(info.lastY) : meta.midi;
          return { ...n, start: meta.start, duration: meta.duration, note: midiToName(baseMidi) };
        });
        onChange(section, updated);
      }
    };
    const onContext = (e)=>{
      if (!editable) return;
      e.preventDefault();
      const st = stateRef.current; const p = getPos(e);
      const hit = st.rects.find(r => p.x>=r.x && p.x<=r.x+r.w && p.y>=r.y && p.y<=r.y+r.h);
      if (!hit || typeof onChange !== 'function') return false;
      if (section === 'chords') {
        const idx = hit.meta.chordIndex;
        const updated = (chords||[]).filter((_, i) => i !== idx);
        onChange('chords', updated);
      } else {
        const src = section==='bass' ? (bass||[]) : (melody||[]);
        const idx = hit.meta.idx;
        const updated = src.filter((_, i) => i !== idx);
        onChange(section, updated);
      }
      return false;
    };
    canvas.addEventListener('mousedown', onDown);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    canvas.addEventListener('contextmenu', onContext);
    return () => {
      canvas.removeEventListener('mousedown', onDown);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      canvas.removeEventListener('contextmenu', onContext);
    };
  }, [editable, section, chords, bass, melody, bpm, onChange]);

  return (
    <div className="w-full bg-black/60 rounded-xl overflow-hidden border border-white/10">
      <div className="h-60">
        <canvas ref={canvasRef} className="w-full h-full" />
      </div>
      <div className="flex items-center gap-2 px-3 py-2 bg-black/40 border-t border-white/10">
        <span className="text-xs text-gray-300">Zoom</span>
        <input type="range" min={1} max={4} step={0.5} value={zoom} onChange={(e)=>setZoom(parseFloat(e.target.value))} className="w-40" />
        <span className="text-xs text-gray-400">{zoom.toFixed(1)}x</span>
      </div>
    </div>
  );
}
