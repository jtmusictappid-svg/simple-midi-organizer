import React, { useState, useRef, useEffect } from 'react';
import { 
  Play, Pause, Download, Dice1, Music, Volume2, Upload, Folder
} from 'lucide-react';
import * as Tone from 'tone';
import MidiExporter from './utils/MidiExporter';
import MidiParser from './utils/MidiParser';

// Admin check - replace with your actual admin logic
const isAdmin = () => {
  return window.location.hostname === 'localhost' || window.location.search.includes('admin=true');
};

function App() {
  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedGenre, setSelectedGenre] = useState('trap');
  const [selectedKey, setSelectedKey] = useState('Am');
  const [bpm, setBpm] = useState(140);
  const [currentProgression, setCurrentProgression] = useState(null);
  const [chords, setChords] = useState([]);
  const [bass, setBass] = useState([]);
  const [melody, setMelody] = useState([]);
  const [learningStats, setLearningStats] = useState({
    totalGenerated: 0,
    mostUsedGenre: 'trap',
    avgBpm: 140
  });

  // Piano roll state
  const [selectedSection, setSelectedSection] = useState('chords');
  
  // Audio references
  const synthRef = useRef(null);
  const bassRef = useRef(null);
  const melodyRef = useRef(null);
  const midiExporter = useRef(new MidiExporter());
  const midiParser = useRef(new MidiParser());
  
  // Storage state
  const [uploadedProgressions, setUploadedProgressions] = useState([]);
  const [useUploadedOnly, setUseUploadedOnly] = useState(false);
  
  // Load stored progressions on mount
  useEffect(() => {
    const stored = localStorage.getItem('uploadedProgressions');
    if (stored) {
      const progressions = JSON.parse(stored);
      setUploadedProgressions(progressions);
      midiParser.current.uploadedProgressions = progressions;
    }
    
    const useUploaded = localStorage.getItem('useUploadedOnly');
    if (useUploaded === 'true') {
      setUseUploadedOnly(true);
    }
  }, []);
  
  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      if (synthRef.current) synthRef.current.dispose();
      if (bassRef.current) bassRef.current.dispose();
      if (melodyRef.current) melodyRef.current.dispose();
      Tone.Transport.stop();
      Tone.Transport.cancel();
    };
  }, []);

  const genres = ['trap', 'rnb', 'jazz', 'gospel', 'funk', 'house', 'ambient'];
  const keys = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const modes = ['m', 'maj', 'min', 'dim', 'aug'];

  const handleRandomize = () => {
    const randomGenre = genres[Math.floor(Math.random() * genres.length)];
    const randomKey = keys[Math.floor(Math.random() * keys.length)];
    const randomMode = modes[Math.floor(Math.random() * modes.length)];
    const randomBpm = Math.floor(Math.random() * (180 - 80) + 80);
    
    setSelectedGenre(randomGenre);
    setSelectedKey(randomKey + randomMode);
    setBpm(randomBpm);
  };

  const handleGenerate = () => {
    if (useUploadedOnly && uploadedProgressions.length > 0) {
      // Use ONLY uploaded progressions
      const randomProgression = midiParser.current.getRandomProgression();
      if (randomProgression) {
        setChords(randomProgression.chords);
        setBass(randomProgression.bass);
        setMelody(randomProgression.melody);
        setBpm(randomProgression.bpm);
        setCurrentProgression(randomProgression);
        
        // Update learning stats (admin only)
        if (isAdmin()) {
          setLearningStats(prev => ({
            ...prev,
            totalGenerated: prev.totalGenerated + 1,
            mostUsedGenre: selectedGenre
          }));
        }
        return;
      }
    }
    
    // Fallback to generated progressions if no uploads or not using uploaded only
    const newChords = generateChords(selectedGenre, selectedKey);
    const newBass = generateBass(selectedGenre, selectedKey);
    const newMelody = generateMelody(selectedGenre, selectedKey);
    
    setChords(newChords);
    setBass(newBass);
    setMelody(newMelody);
    setCurrentProgression({ chords: newChords, bass: newBass, melody: newMelody });
    
    // Update learning stats (admin only)
    if (isAdmin()) {
      setLearningStats(prev => ({
        ...prev,
        totalGenerated: prev.totalGenerated + 1
      }));
    }
  };
  
  const handleFolderUpload = async (event) => {
    const files = Array.from(event.target.files);
    if (files.length === 0) return;
    
    try {
      const progressions = await midiParser.current.parseFolder(files);
      const updatedProgressions = [...uploadedProgressions, ...progressions];
      
      setUploadedProgressions(updatedProgressions);
      localStorage.setItem('uploadedProgressions', JSON.stringify(updatedProgressions));
      
      // Auto-enable uploaded only mode
      setUseUploadedOnly(true);
      localStorage.setItem('useUploadedOnly', 'true');
      
      alert(`Successfully uploaded ${progressions.length} MIDI files! They are now saved permanently.`);
    } catch (error) {
      console.error('Upload failed:', error);
      alert('Failed to upload MIDI files. Please try again.');
    }
  };
  
  const handleSingleFileUpload = async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    
    try {
      const progression = await midiParser.current.parseFile(file);
      const updatedProgressions = [...uploadedProgressions, progression];
      
      setUploadedProgressions(updatedProgressions);
      localStorage.setItem('uploadedProgressions', JSON.stringify(updatedProgressions));
      
      alert(`Successfully uploaded "${file.name}"! It is now saved permanently.`);
    } catch (error) {
      console.error('Upload failed:', error);
      alert('Failed to upload MIDI file. Please try again.');
    }
  };

  const generateChords = (genre, key) => {
    // Better chord generation with actual notes
    const chordProgressions = {
      trap: ['Am', 'F', 'C', 'G'],
      rnb: ['Cmaj7', 'Am7', 'F', 'G7'],
      jazz: ['Cmaj7', 'A7', 'Dm7', 'G7'],
      gospel: ['C', 'Am', 'F', 'G'],
      funk: ['C7', 'F7', 'G7', 'C7'],
      house: ['Am', 'F', 'G', 'Em'],
      ambient: ['Am', 'C', 'F', 'G']
    };
    
    const progression = chordProgressions[genre] || chordProgressions.trap;
    
    return progression.map((chordName, index) => ({
      id: index,
      name: chordName,
      notes: getChordNotes(chordName, 4), // 4th octave
      start: index * 1, // 1 second per chord
      duration: 0.8,
      velocity: 80
    }));
  };
  
  const getChordNotes = (chordName, octave = 4) => {
    const chordMap = {
      'C': ['C', 'E', 'G'],
      'Cmaj7': ['C', 'E', 'G', 'B'],
      'C7': ['C', 'E', 'G', 'Bb'],
      'Am': ['A', 'C', 'E'],
      'Am7': ['A', 'C', 'E', 'G'],
      'A7': ['A', 'C#', 'E', 'G'],
      'F': ['F', 'A', 'C'],
      'F7': ['F', 'A', 'C', 'Eb'],
      'G': ['G', 'B', 'D'],
      'G7': ['G', 'B', 'D', 'F'],
      'Dm7': ['D', 'F', 'A', 'C'],
      'Em': ['E', 'G', 'B']
    };
    
    const notes = chordMap[chordName] || chordMap['C'];
    return notes.map(note => `${note}${octave}`);
  };

  const generateBass = (genre, key) => {
    return [
      { id: 0, note: 'A2', start: 0, duration: 2, velocity: 90 },
      { id: 1, note: 'F2', start: 2, duration: 2, velocity: 90 }
    ];
  };

  const generateMelody = (genre, key) => {
    return [
      { id: 0, note: 'C5', start: 0, duration: 0.25, velocity: 70 },
      { id: 1, note: 'E5', start: 0.25, duration: 0.25, velocity: 70 },
      { id: 2, note: 'G5', start: 0.5, duration: 0.5, velocity: 75 }
    ];
  };

  const handlePlay = async () => {
    if (!currentProgression) {
      handleGenerate();
      return;
    }

    if (Tone.context.state !== 'running') {
      await Tone.start();
    }

    if (isPlaying) {
      // Stop playback
      Tone.Transport.stop();
      Tone.Transport.cancel(); // Clear all scheduled events
      setIsPlaying(false);
      
      // Dispose of existing synths
      if (synthRef.current) {
        synthRef.current.dispose();
        synthRef.current = null;
      }
      if (bassRef.current) {
        bassRef.current.dispose();
        bassRef.current = null;
      }
      if (melodyRef.current) {
        melodyRef.current.dispose();
        melodyRef.current = null;
      }
    } else {
      // Start playback
      setIsPlaying(true);
      
      // Create new synths
      synthRef.current = new Tone.PolySynth().toDestination();
      bassRef.current = new Tone.MonoSynth().toDestination();
      melodyRef.current = new Tone.Synth().toDestination();
      
      // Set BPM
      Tone.Transport.bpm.value = bpm;
      
      // Schedule chord events
      chords.forEach(chord => {
        if (chord.notes && chord.notes.length > 0) {
          Tone.Transport.schedule((time) => {
            synthRef.current?.triggerAttackRelease(chord.notes, chord.duration, time, chord.velocity / 127);
          }, chord.start);
        }
      });
      
      // Schedule bass events
      bass.forEach(bassNote => {
        Tone.Transport.schedule((time) => {
          bassRef.current?.triggerAttackRelease(bassNote.note, bassNote.duration, time, bassNote.velocity / 127);
        }, bassNote.start);
      });
      
      // Schedule melody events  
      melody.forEach(melodyNote => {
        Tone.Transport.schedule((time) => {
          melodyRef.current?.triggerAttackRelease(melodyNote.note, melodyNote.duration, time, melodyNote.velocity / 127);
        }, melodyNote.start);
      });
      
      // Calculate total duration and auto-stop
      const maxDuration = Math.max(
        ...chords.map(c => c.start + c.duration),
        ...bass.map(b => b.start + b.duration),
        ...melody.map(m => m.start + m.duration)
      );
      
      // Start transport
      Tone.Transport.start();
      
      // Auto-stop after progression completes
      setTimeout(() => {
        if (isPlaying) {
          Tone.Transport.stop();
          Tone.Transport.cancel();
          setIsPlaying(false);
          
          // Clean up synths
          if (synthRef.current) {
            synthRef.current.dispose();
            synthRef.current = null;
          }
          if (bassRef.current) {
            bassRef.current.dispose();
            bassRef.current = null;
          }
          if (melodyRef.current) {
            melodyRef.current.dispose();
            melodyRef.current = null;
          }
        }
      }, (maxDuration + 1) * 1000); // Add 1 second buffer
    }
  };

  const handleExport = () => {
    if (!currentProgression) return;
    
    // Create filename: Brand_Genre_BPM_Key
    const filename = `Houdini_${selectedGenre.charAt(0).toUpperCase() + selectedGenre.slice(1)}_${bpm}BPM_${selectedKey}.mid`;
    
    // Use proper MIDI export
    try {
      midiExporter.current.exportMidi(chords, bass, melody, bpm, filename);
    } catch (error) {
      console.error('MIDI export failed:', error);
      // Fallback to simple export
      const blob = new Blob(['MIDI DATA'], { type: 'audio/midi' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const renderPianoRoll = () => {
    const currentData = selectedSection === 'chords' ? chords : 
                       selectedSection === 'bass' ? bass : melody;
    
    return (
      <div className="bg-gray-900 rounded-lg p-4 h-80 relative">
        <div className="flex justify-between items-center mb-2">
          <div className="text-white text-sm">Piano Roll - {selectedSection.toUpperCase()}</div>
          <div className="text-gray-400 text-xs">
            {currentData.length} {selectedSection === 'chords' ? 'chords' : 'notes'}
          </div>
        </div>
        
        {/* Piano Roll Grid */}
        <div className="relative h-60 bg-black rounded">
          {/* Time grid */}
          <div className="absolute inset-0 grid grid-cols-16 gap-px">
            {Array.from({ length: 16 }, (_, i) => (
              <div key={i} className="bg-gray-800 border-r border-gray-700" />
            ))}
          </div>
          
          {/* Note bars */}
          {currentData.map((item, index) => {
            const startX = (item.start / 4) * 100; // Assuming 4-second view
            const width = Math.max((item.duration / 4) * 100, 2); // Minimum 2% width
            const height = selectedSection === 'chords' ? 40 : 20;
            const top = (index * (height + 5)) % 200; // Wrap around if too many notes
            
            return (
              <div
                key={item.id}
                className="absolute bg-blue-500 hover:bg-blue-400 rounded-sm cursor-pointer transition-colors"
                style={{
                  left: `${Math.min(startX, 95)}%`,
                  width: `${Math.min(width, 100 - startX)}%`,
                  height: `${height}px`,
                  top: `${top}px`
                }}
                title={
                  selectedSection === 'chords' 
                    ? `${item.name}: ${item.notes?.join(', ') || 'N/A'}`
                    : `${item.note} (${item.velocity})`
                }
              >
                <div className="text-xs text-white p-1 truncate">
                  {selectedSection === 'chords' ? item.name : item.note}
                </div>
              </div>
            );
          })}
          
          {/* Empty state */}
          {currentData.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="text-gray-500 text-sm">
                No {selectedSection} generated yet - hit Generate!
              </div>
            </div>
          )}
        </div>
        
        {/* Timeline */}
        <div className="flex justify-between text-gray-400 text-xs mt-2">
          <span>0s</span>
          <span>1s</span>
          <span>2s</span>
          <span>3s</span>
          <span>4s</span>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-900 via-blue-900 to-indigo-900 p-4">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-6xl font-bold text-white tracking-wider mb-4">
            SIMPLE MIDI ORGANIZER
          </h1>
          <div className="flex justify-center gap-4">
            <label className="bg-white/20 hover:bg-white/30 text-white px-4 py-2 rounded-lg transition-all cursor-pointer">
              <Upload className="w-4 h-4 inline mr-2" />
              Upload Folder
              <input
                type="file"
                multiple
                accept=".mid,.midi"
                onChange={handleFolderUpload}
                className="hidden"
                webkitdirectory=""
                directory=""
              />
            </label>
            <label className="bg-white/20 hover:bg-white/30 text-white px-4 py-2 rounded-lg transition-all cursor-pointer">
              <Folder className="w-4 h-4 inline mr-2" />
              Browse Files
              <input
                type="file"
                accept=".mid,.midi"
                onChange={handleSingleFileUpload}
                className="hidden"
              />
            </label>
          </div>
          
          {/* Upload Status */}
          {uploadedProgressions.length > 0 && (
            <div className="text-center mt-4">
              <div className="bg-green-500/20 border border-green-500/30 rounded-lg px-4 py-2 inline-block">
                <span className="text-green-300 font-medium">
                  📁 {uploadedProgressions.length} MIDI files stored permanently
                </span>
                {useUploadedOnly && (
                  <div className="text-green-200 text-sm mt-1">
                    ✅ Using ONLY your uploaded progressions
                  </div>
                )}
              </div>
              
              {/* File Browser (Admin Only) */}
              {isAdmin() && (
                <div className="mt-4 max-w-md mx-auto">
                  <details className="bg-white/10 rounded-lg">
                    <summary className="text-white cursor-pointer p-3 hover:bg-white/20 rounded-lg">
                      📂 Browse Uploaded Files ({uploadedProgressions.length})
                    </summary>
                    <div className="max-h-48 overflow-y-auto p-3 space-y-2">
                      {uploadedProgressions.map((prog, index) => (
                        <div 
                          key={index}
                          className="bg-white/10 rounded p-2 text-left cursor-pointer hover:bg-white/20 transition-colors"
                          onClick={() => {
                            setChords(prog.chords || []);
                            setBass(prog.bass || []);
                            setMelody(prog.melody || []);
                            setBpm(prog.bpm || 120);
                            setCurrentProgression(prog);
                          }}
                        >
                          <div className="text-white text-sm font-medium truncate">
                            {prog.filename}
                          </div>
                          <div className="text-gray-400 text-xs">
                            {prog.bpm}bpm • {prog.duration?.toFixed(1)}s • {(prog.chords?.length || 0)} chords
                          </div>
                        </div>
                      ))}
                    </div>
                  </details>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Panel - Controls */}
          <div className="space-y-6">
            {/* Randomize Button */}
            <div className="flex justify-center mb-4">
              <button 
                onClick={handleRandomize}
                className="bg-gradient-to-r from-pink-500 to-purple-600 hover:from-pink-600 hover:to-purple-700 text-white p-3 rounded-full transition-all transform hover:scale-105 shadow-lg"
              >
                <Dice1 className="w-6 h-6" />
              </button>
            </div>

            {/* Genre Selection */}
            <div className="bg-white/10 rounded-lg p-4 backdrop-blur-sm">
              <label className="text-white text-sm font-medium block mb-2">Genre</label>
              <select 
                value={selectedGenre} 
                onChange={(e) => setSelectedGenre(e.target.value)}
                className="w-full bg-black/30 text-white rounded p-2 border border-white/20"
              >
                {genres.map(genre => (
                  <option key={genre} value={genre}>{genre.toUpperCase()}</option>
                ))}
              </select>
            </div>

            {/* Key Selection */}
            <div className="bg-white/10 rounded-lg p-4 backdrop-blur-sm">
              <label className="text-white text-sm font-medium block mb-2">Key</label>
              <select 
                value={selectedKey} 
                onChange={(e) => setSelectedKey(e.target.value)}
                className="w-full bg-black/30 text-white rounded p-2 border border-white/20"
              >
                {keys.map(key => 
                  modes.map(mode => (
                    <option key={key+mode} value={key+mode}>{key}{mode}</option>
                  ))
                )}
              </select>
            </div>

            {/* BPM */}
            <div className="bg-white/10 rounded-lg p-4 backdrop-blur-sm">
              <label className="text-white text-sm font-medium block mb-2">BPM: {bpm}</label>
              <input
                type="range"
                min="80"
                max="200"
                value={bpm}
                onChange={(e) => setBpm(parseInt(e.target.value))}
                className="w-full"
              />
            </div>

            {/* Generate Button */}
            <button 
              onClick={handleGenerate}
              className="w-full bg-gradient-to-r from-green-500 to-blue-600 hover:from-green-600 hover:to-blue-700 text-white font-bold py-4 px-6 rounded-lg transition-all transform hover:scale-105 shadow-lg"
            >
              <Music className="w-5 h-5 inline mr-2" />
              GENERATE
            </button>

            {/* Admin Learning Stats & Controls */}
            {isAdmin() && (
              <>
                <div className="bg-red-500/20 border border-red-500/30 rounded-lg p-4">
                  <h3 className="text-red-300 font-bold mb-2">🔧 ADMIN STATS</h3>
                  <div className="text-red-200 text-sm space-y-1">
                    <div>Generated: {learningStats.totalGenerated}</div>
                    <div>Popular: {learningStats.mostUsedGenre}</div>
                    <div>Avg BPM: {learningStats.avgBpm}</div>
                    <div>Stored Files: {uploadedProgressions.length}</div>
                  </div>
                </div>
                
                {/* Admin Controls */}
                {uploadedProgressions.length > 0 && (
                  <div className="bg-orange-500/20 border border-orange-500/30 rounded-lg p-4">
                    <h3 className="text-orange-300 font-bold mb-2">🗂️ MANAGE FILES</h3>
                    <div className="space-y-2">
                      <button
                        onClick={() => {
                          localStorage.removeItem('uploadedProgressions');
                          localStorage.removeItem('useUploadedOnly');
                          setUploadedProgressions([]);
                          setUseUploadedOnly(false);
                          midiParser.current.uploadedProgressions = [];
                          alert('All stored files cleared!');
                        }}
                        className="w-full bg-red-600 hover:bg-red-700 text-white px-3 py-1 rounded text-sm transition-all"
                      >
                        Clear All Files
                      </button>
                      <button
                        onClick={() => {
                          setUseUploadedOnly(!useUploadedOnly);
                          localStorage.setItem('useUploadedOnly', (!useUploadedOnly).toString());
                        }}
                        className={`w-full px-3 py-1 rounded text-sm transition-all ${
                          useUploadedOnly 
                            ? 'bg-green-600 hover:bg-green-700 text-white' 
                            : 'bg-gray-600 hover:bg-gray-700 text-white'
                        }`}
                      >
                        {useUploadedOnly ? 'Using Uploaded Only ✅' : 'Enable Uploaded Only'}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Center Panel - Piano Roll */}
          <div className="lg:col-span-2 space-y-4">
            {/* Progression Info */}
            {currentProgression && (
              <div className="bg-white/10 rounded-lg p-4 backdrop-blur-sm">
                <div className="text-white text-sm font-medium mb-2">Current Progression</div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs text-gray-300">
                  <div>
                    <span className="text-gray-400">Source:</span>
                    <br />
                    {currentProgression.filename || 'Generated'}
                  </div>
                  <div>
                    <span className="text-gray-400">Duration:</span>
                    <br />
                    {currentProgression.duration ? `${currentProgression.duration.toFixed(1)}s` : 'N/A'}
                  </div>
                  <div>
                    <span className="text-gray-400">Chords:</span>
                    <br />
                    {chords.length}
                  </div>
                  <div>
                    <span className="text-gray-400">Notes:</span>
                    <br />
                    {bass.length + melody.length}
                  </div>
                </div>
              </div>
            )}
            
            {/* Section Selector */}
            <div className="flex justify-center gap-2 mb-4">
              {['chords', 'bass', 'melody'].map(section => (
                <button
                  key={section}
                  onClick={() => setSelectedSection(section)}
                  className={`px-4 py-2 rounded-lg transition-all ${
                    selectedSection === section 
                      ? 'bg-blue-500 text-white' 
                      : 'bg-white/20 text-white hover:bg-white/30'
                  }`}
                >
                  {section.toUpperCase()}
                </button>
              ))}
            </div>

            {/* Piano Roll */}
            {renderPianoRoll()}

            {/* Playback Controls */}
            <div className="flex justify-center gap-4 mt-6">
              <button 
                onClick={handlePlay}
                className="bg-green-500 hover:bg-green-600 text-white p-4 rounded-full transition-all transform hover:scale-105 shadow-lg"
              >
                {isPlaying ? <Pause className="w-6 h-6" /> : <Play className="w-6 h-6" />}
              </button>
              <button 
                onClick={handleExport}
                disabled={!currentProgression}
                className="bg-blue-500 hover:bg-blue-600 disabled:bg-gray-500 text-white p-4 rounded-full transition-all transform hover:scale-105 shadow-lg disabled:transform-none"
              >
                <Download className="w-6 h-6" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;