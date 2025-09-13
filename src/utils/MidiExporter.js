import { Midi } from '@tonejs/midi';

class MidiExporter {
  constructor() {
    this.midi = new Midi();
  }

  createProgression(chords, bass, melody, bpm = 120) {
    console.log('Creating MIDI with:', { 
      chords: chords?.length, 
      bass: bass?.length, 
      melody: melody?.length, 
      bpm 
    });
    
    // Create a new MIDI file
    const midi = new Midi();
    
    // Set tempo (bpm as the only argument)
    // Incorrect order would set BPM to 0 and break timing
    midi.header.setTempo(bpm);
    console.log('Set BPM to:', bpm);
    
    let totalNotes = 0;
    
    // Create tracks only if we have data
    if (chords && chords.length > 0) {
      const chordTrack = midi.addTrack();
      chordTrack.name = 'Chords';
      chordTrack.channel = 0;
      
      chords.forEach((chord, index) => {
        console.log(`Processing chord ${index}:`, chord);
        
        if (chord.notes && Array.isArray(chord.notes)) {
          chord.notes.forEach(noteName => {
            const midiNote = this.noteToMidi(noteName);
            console.log(`Adding chord note: ${noteName} -> MIDI ${midiNote}`);
            
            chordTrack.addNote({
              midi: midiNote,
              time: chord.start || 0,
              duration: chord.duration || 1.0,
              velocity: (chord.velocity || 80) / 127
            });
            totalNotes++;
          });
        } else if (chord.name) {
          // Single chord name - convert to basic triad
          const root = chord.name.replace(/[^A-G#b]/g, '');
          const chordNotes = this.getBasicChord(root);
          
          chordNotes.forEach(noteName => {
            const midiNote = this.noteToMidi(noteName);
            console.log(`Adding basic chord note: ${noteName} -> MIDI ${midiNote}`);
            
            chordTrack.addNote({
              midi: midiNote,
              time: chord.start || 0,
              duration: chord.duration || 1.0,
              velocity: (chord.velocity || 80) / 127
            });
            totalNotes++;
          });
        }
      });
    }
    
    if (bass && bass.length > 0) {
      const bassTrack = midi.addTrack();
      bassTrack.name = 'Bass';
      bassTrack.channel = 1;
      
      bass.forEach((bassNote, index) => {
        console.log(`Processing bass ${index}:`, bassNote);
        
        const midiNote = this.noteToMidi(bassNote.note || 'C2');
        console.log(`Adding bass note: ${bassNote.note} -> MIDI ${midiNote}`);
        
        bassTrack.addNote({
          midi: midiNote,
          time: bassNote.start || 0,
          duration: bassNote.duration || 1.0,
          velocity: (bassNote.velocity || 90) / 127
        });
        totalNotes++;
      });
    }
    
    if (melody && melody.length > 0) {
      const melodyTrack = midi.addTrack();
      melodyTrack.name = 'Melody';
      melodyTrack.channel = 2;
      
      melody.forEach((melodyNote, index) => {
        console.log(`Processing melody ${index}:`, melodyNote);
        
        const midiNote = this.noteToMidi(melodyNote.note || 'C5');
        console.log(`Adding melody note: ${melodyNote.note} -> MIDI ${midiNote}`);
        
        melodyTrack.addNote({
          midi: midiNote,
          time: melodyNote.start || 0,
          duration: melodyNote.duration || 0.5,
          velocity: (melodyNote.velocity || 70) / 127
        });
        totalNotes++;
      });
    }
    
    // Add a fallback track if no notes were added
    if (totalNotes === 0) {
      console.warn('No notes found, adding fallback C major chord');
      const fallbackTrack = midi.addTrack();
      fallbackTrack.name = 'Fallback';
      fallbackTrack.channel = 0;
      
      // Add a basic C major chord
      ['C4', 'E4', 'G4'].forEach((note, i) => {
        fallbackTrack.addNote({
          midi: this.noteToMidi(note),
          time: 0,
          duration: 2.0,
          velocity: 0.6
        });
        totalNotes++;
      });
    }
    
    console.log(`MIDI created with ${totalNotes} total notes`);
    return midi;
  }
  
  getBasicChord(root) {
    const chordMap = {
      'C': ['C4', 'E4', 'G4'],
      'C#': ['C#4', 'F4', 'G#4'],
      'Db': ['Db4', 'F4', 'Ab4'],
      'D': ['D4', 'F#4', 'A4'],
      'D#': ['D#4', 'G4', 'A#4'],
      'Eb': ['Eb4', 'G4', 'Bb4'],
      'E': ['E4', 'G#4', 'B4'],
      'F': ['F4', 'A4', 'C5'],
      'F#': ['F#4', 'A#4', 'C#5'],
      'Gb': ['Gb4', 'Bb4', 'Db5'],
      'G': ['G4', 'B4', 'D5'],
      'G#': ['G#4', 'C5', 'D#5'],
      'Ab': ['Ab4', 'C5', 'Eb5'],
      'A': ['A4', 'C#5', 'E5'],
      'A#': ['A#4', 'D5', 'F5'],
      'Bb': ['Bb4', 'D5', 'F5'],
      'B': ['B4', 'D#5', 'F#5']
    };
    
    return chordMap[root] || chordMap['C'];
  }
  
  noteToMidi(note) {
    const noteMap = {
      'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3, 
      'E': 4, 'F': 5, 'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8, 
      'Ab': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11
    };
    
    const match = note.match(/([A-G][#b]?)(\d+)/);
    if (!match) return 60; // Default to C4
    
    const [, noteName, octave] = match;
    const noteNumber = noteMap[noteName];
    const octaveNumber = parseInt(octave);
    
    return noteNumber + (octaveNumber + 1) * 12;
  }
  
  exportMidi(chords, bass, melody, bpm, filename) {
    const midi = this.createProgression(chords, bass, melody, bpm);
    const array = midi.toArray();
    console.log('MIDI byte length:', array?.length || 0);
    
    // Ensure filename has .mid extension
    const safeFilename = (filename && /\.mid(i)?$/i.test(filename)) ? filename : `${filename || 'export'}.mid`;
    
    // Construct a Blob from the MIDI byte array
    const blob = new Blob([array], { type: 'audio/midi' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safeFilename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // Revoke URL after a short delay to avoid truncating downloads in some browsers
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    
    return midi;
  }
}

export default MidiExporter;
