import { parseMidi } from 'midi-parser-js';
import { Midi } from '@tonejs/midi';
import AdvancedMidiAnalyzer from './AdvancedMidiAnalyzer';

class MidiParser {
  constructor() {
    this.uploadedProgressions = [];
    this.analyzer = new AdvancedMidiAnalyzer();
  }

  async parseFile(file) {
    return new Promise((resolve, reject) => {
      console.log(`Starting to parse file: ${file.name}`);
      
      const reader = new FileReader();
      
      reader.onload = async (e) => {
        try {
          const arrayBuffer = e.target.result;
          console.log(`File loaded, size: ${arrayBuffer.byteLength} bytes`);
          
          // Try multiple parsing methods
          let midi = null;
          let parseMethod = '';
          
          try {
            // Method 1: Try @tonejs/midi first
            midi = new Midi(arrayBuffer);
            parseMethod = '@tonejs/midi';
            console.log('Successfully parsed with @tonejs/midi');
          } catch (error1) {
            console.warn('Failed with @tonejs/midi:', error1.message);
            
            try {
              // Method 2: Try midi-parser-js as backup
              const uint8Array = new Uint8Array(arrayBuffer);
              midi = parseMidi(uint8Array);
              parseMethod = 'midi-parser-js';
              console.log('Successfully parsed with midi-parser-js');
            } catch (error2) {
              console.error('Failed with both parsers:', error1.message, error2.message);
              throw new Error(`Could not parse MIDI file: ${error1.message}`);
            }
          }
          
          const progression = {
            filename: file.name,
            parseMethod: parseMethod,
            chords: [],
            bass: [],
            melody: [],
            bpm: this.extractBPM(midi),
            key: 'C', // Will be detected later
            duration: this.extractDuration(midi),
            rawMidi: midi // Keep reference for advanced analysis
          };
          
          console.log(`Extracted BPM: ${progression.bpm}, Duration: ${progression.duration}`);
          
          // Skip advanced analyzer for now - use simple parsing
          console.log('Using simple parsing method for reliability');
          const fallback = this.simpleParse(midi);
          progression.chords = fallback.chords;
          progression.bass = fallback.bass;
          progression.melody = fallback.melody;
          
          console.log(`Simple parse result: ${progression.chords.length} chords, ${progression.bass.length} bass notes, ${progression.melody.length} melody notes`);
          
          // Detect key
          try {
            progression.key = this.detectKey(progression);
            console.log(`Detected key: ${progression.key}`);
          } catch (keyError) {
            console.warn('Key detection failed:', keyError.message);
            progression.key = 'C'; // Default
          }
          
          resolve(progression);
        } catch (error) {
          console.error('Parse error:', error);
          reject(error);
        }
      };
      
      reader.onerror = (error) => {
        console.error('FileReader error:', error);
        reject(error);
      };
      
      reader.readAsArrayBuffer(file);
    });
  }
  
  extractBPM(midi) {
    try {
      // For @tonejs/midi
      if (midi.header && midi.header.tempos && midi.header.tempos.length > 0) {
        return midi.header.tempos[0].bpm || 120;
      }
      
      // For midi-parser-js
      if (midi.tracks) {
        for (const track of midi.tracks) {
          if (track.events) {
            for (const event of track.events) {
              if (event.type === 'setTempo' && event.microsecondsPerBeat) {
                return Math.round(60000000 / event.microsecondsPerBeat);
              }
            }
          }
        }
      }
      
      return 120; // Default BPM
    } catch (error) {
      console.warn('BPM extraction failed:', error.message);
      return 120;
    }
  }
  
  extractDuration(midi) {
    try {
      // For @tonejs/midi
      if (midi.duration !== undefined) {
        return midi.duration;
      }
      
      // For midi-parser-js - calculate from last event
      let maxTime = 0;
      if (midi.tracks) {
        for (const track of midi.tracks) {
          if (track.events) {
            let currentTime = 0;
            for (const event of track.events) {
              currentTime += event.deltaTime || 0;
              maxTime = Math.max(maxTime, currentTime);
            }
          }
        }
      }
      
      return maxTime / 1000; // Convert to seconds
    } catch (error) {
      console.warn('Duration extraction failed:', error.message);
      return 4; // Default 4 seconds
    }
  }
  
  simpleParse(midi) {
    const chords = [];
    const bass = [];
    const melody = [];
    
    try {
      console.log('🔍 Simple parse input:', midi);
      console.log('📊 MIDI object keys:', Object.keys(midi));
      console.log('📊 Tracks found:', midi.tracks?.length || 0);
      
      // Handle different MIDI parser formats
      let tracksToProcess = [];
      
      if (midi.tracks && Array.isArray(midi.tracks)) {
        tracksToProcess = midi.tracks;
        console.log('✅ Using @tonejs/midi format');
      } else if (midi.track && Array.isArray(midi.track)) {
        tracksToProcess = midi.track;
        console.log('✅ Using midi-parser-js format');
      } else {
        console.error('❌ No tracks found in MIDI data');
        return { chords, bass, melody };
      }
      
      let totalNotes = 0;
      
      tracksToProcess.forEach((track, trackIndex) => {
        console.log(`📤 Track ${trackIndex}:`, track.name || 'Unnamed');
        console.log(`📤 Track keys:`, Object.keys(track));
        
        // Handle different note formats
        let notesToProcess = [];
        
        if (track.notes && Array.isArray(track.notes)) {
          notesToProcess = track.notes;
          console.log(`📤 Found ${notesToProcess.length} notes in track.notes`);
        } else if (track.events && Array.isArray(track.events)) {
          // Convert events to notes for midi-parser-js format
          notesToProcess = track.events.filter(event => 
            event.type === 'noteOn' || event.type === 9
          ).map(event => ({
            name: this.midiToNoteName(event.data?.[0] || event.noteNumber || 60),
            midi: event.data?.[0] || event.noteNumber || 60,
            time: event.playTime || event.deltaTime || 0,
            duration: 0.5,
            velocity: (event.data?.[1] || event.velocity || 80) / 127
          }));
          console.log(`📤 Converted ${notesToProcess.length} events to notes`);
        }
        
        if (notesToProcess.length === 0) {
          console.log(`⚠️ No notes found in track ${trackIndex}`);
          return;
        }
        
        notesToProcess.forEach((note, noteIndex) => {
          totalNotes++;
          
          const noteData = {
            id: Math.random().toString(36),
            note: note.name || this.midiToNoteName(note.midi || 60),
            start: note.time || 0,
            duration: note.duration || 0.5,
            velocity: Math.round((note.velocity || 0.7) * 127),
            midi: note.midi || 60
          };
          
          console.log(`🎵 Note ${noteIndex}:`, noteData.note, `MIDI: ${noteData.midi}`, `Time: ${noteData.start}`);
          
          // Create more chords by using smaller time windows
          const timeThreshold = 0.125; // Much smaller window = more separate chords
          const existingChord = chords.find(chord => 
            Math.abs(chord.start - noteData.start) < timeThreshold
          );
          
          if (existingChord && existingChord.notes.length < 4) { // Limit chord size
            existingChord.notes.push(noteData.note);
            console.log(`🔷 → Added to existing CHORD at time ${existingChord.start} (${existingChord.notes.length} notes)`);
          } else {
            const newChord = {
              id: noteData.id,
              name: noteData.note.replace(/\d+/, '') + 'm',
              notes: [noteData.note],
              start: noteData.start,
              duration: noteData.duration,
              velocity: noteData.velocity
            };
            chords.push(newChord);
            console.log(`🔶 → Created new CHORD at time ${newChord.start}`);
          }
          
          // Also add to bass/melody for variety
          if (noteData.midi < 55) {
            bass.push(noteData);
          } else if (noteData.midi > 67) {
            melody.push(noteData);
          }
        });
      });
      
      console.log(`✅ Simple parse complete: ${totalNotes} total notes processed`);
      console.log(`📊 Results: ${chords.length} chords, ${bass.length} bass, ${melody.length} melody`);
      
    } catch (error) {
      console.error('❌ Simple parse failed:', error);
      console.error('Error details:', error.stack);
    }
    
    return { chords, bass, melody };
  }
  
  midiToNoteName(midiNumber) {
    const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    const octave = Math.floor(midiNumber / 12) - 1;
    const noteIndex = midiNumber % 12;
    return noteNames[noteIndex] + octave;
  }
  
  detectKey(progression) {
    // Advanced key detection based on chord analysis
    const noteCount = {};
    const chordNames = [];
    
    // Count all notes and collect chord names
    [...progression.chords, ...progression.bass, ...progression.melody].forEach(item => {
      if (item.notes) {
        item.notes.forEach(note => {
          const noteName = note.replace(/\d+/, '');
          noteCount[noteName] = (noteCount[noteName] || 0) + 1;
        });
      } else if (item.note) {
        const noteName = item.note.replace(/\d+/, '');
        noteCount[noteName] = (noteCount[noteName] || 0) + 1;
      }
      
      // Collect chord names if available
      if (item.name && typeof item.name === 'string') {
        chordNames.push(item.name);
      }
    });
    
    // Analyze chord progressions for key signatures
    const keySignatures = {
      // Major keys
      'C': ['C', 'Dm', 'Em', 'F', 'G', 'Am'],
      'G': ['G', 'Am', 'Bm', 'C', 'D', 'Em'],
      'D': ['D', 'Em', 'F#m', 'G', 'A', 'Bm'],
      'A': ['A', 'Bm', 'C#m', 'D', 'E', 'F#m'],
      'E': ['E', 'F#m', 'G#m', 'A', 'B', 'C#m'],
      'F': ['F', 'Gm', 'Am', 'Bb', 'C', 'Dm'],
      'Bb': ['Bb', 'Cm', 'Dm', 'Eb', 'F', 'Gm'],
      'Eb': ['Eb', 'Fm', 'Gm', 'Ab', 'Bb', 'Cm'],
      // Minor keys  
      'Am': ['Am', 'Bdim', 'C', 'Dm', 'Em', 'F', 'G'],
      'Em': ['Em', 'F#dim', 'G', 'Am', 'Bm', 'C', 'D'],
      'Bm': ['Bm', 'C#dim', 'D', 'Em', 'F#m', 'G', 'A'],
      'F#m': ['F#m', 'G#dim', 'A', 'Bm', 'C#m', 'D', 'E'],
      'C#m': ['C#m', 'D#dim', 'E', 'F#m', 'G#m', 'A', 'B'],
      'Dm': ['Dm', 'Edim', 'F', 'Gm', 'Am', 'Bb', 'C'],
      'Gm': ['Gm', 'Adim', 'Bb', 'Cm', 'Dm', 'Eb', 'F'],
      'Cm': ['Cm', 'Ddim', 'Eb', 'Fm', 'Gm', 'Ab', 'Bb']
    };
    
    // Score each potential key
    let bestKey = 'Cm';
    let bestScore = 0;
    
    Object.entries(keySignatures).forEach(([key, expectedChords]) => {
      let score = 0;
      
      // Check chord name matches
      chordNames.forEach(chordName => {
        const cleanChord = chordName.replace(/[^A-G#b]/g, ''); // Remove chord type suffixes
        if (expectedChords.some(expected => expected.startsWith(cleanChord))) {
          score += 3; // High weight for chord matches
        }
      });
      
      // Check note frequency matches
      expectedChords.forEach(chord => {
        const root = chord.replace(/[^A-G#b]/g, '');
        if (noteCount[root]) {
          score += noteCount[root];
        }
      });
      
      if (score > bestScore) {
        bestScore = score;
        bestKey = key;
      }
    });
    
    console.log(`🎯 Key detection: ${bestKey} (score: ${bestScore})`);
    console.log('📊 Note frequencies:', noteCount);
    console.log('🎵 Chord names found:', chordNames);
    
    return bestKey;
  }
  
  groupNotesToChords(notes) {
    // Group simultaneous notes into chords
    const chords = [];
    const timeThreshold = 0.1; // Notes within 100ms are considered simultaneous
    
    notes.forEach(note => {
      const existingChord = chords.find(chord => 
        Math.abs(chord.start - note.start) < timeThreshold
      );
      
      if (existingChord) {
        existingChord.notes.push(note.note);
      } else {
        chords.push({
          id: Math.random(),
          name: this.getChordName(note.note),
          notes: [note.note],
          start: note.start,
          duration: note.duration,
          velocity: note.velocity
        });
      }
    });
    
    return chords;
  }
  
  getChordName(rootNote) {
    // Simple chord naming - could be more sophisticated
    const note = rootNote.replace(/\d+/, '');
    return note + 'm'; // Default to minor chord
  }
  
  async parseFolder(files) {
    const progressions = [];
    
    for (const file of files) {
      if (file.name.endsWith('.mid') || file.name.endsWith('.midi')) {
        try {
          const progression = await this.parseFile(file);
          progressions.push(progression);
        } catch (error) {
          console.error(`Failed to parse ${file.name}:`, error);
        }
      }
    }
    
    this.uploadedProgressions = progressions;
    return progressions;
  }
  
  getRandomProgression() {
    if (this.uploadedProgressions.length === 0) {
      return null;
    }
    
    const randomIndex = Math.floor(Math.random() * this.uploadedProgressions.length);
    return this.uploadedProgressions[randomIndex];
  }
  
  getAllProgressions() {
    return this.uploadedProgressions;
  }
}

export default MidiParser;