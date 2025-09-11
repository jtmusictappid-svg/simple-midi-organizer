import { Midi } from '@tonejs/midi';

class MidiExporter {
  constructor() {
    this.midi = new Midi();
  }

  createProgression(chords, bass, melody, bpm = 120) {
    // Create a new MIDI file
    const midi = new Midi();
    
    // Set tempo
    midi.header.setTempo(0, bpm);
    
    // Create tracks
    const chordTrack = midi.addTrack();
    chordTrack.name = 'Chords';
    chordTrack.channel = 0;
    
    const bassTrack = midi.addTrack();
    bassTrack.name = 'Bass';
    bassTrack.channel = 1;
    
    const melodyTrack = midi.addTrack();
    melodyTrack.name = 'Melody';
    melodyTrack.channel = 2;
    
    // Add chord notes
    chords.forEach(chord => {
      if (chord.notes && Array.isArray(chord.notes)) {
        chord.notes.forEach(note => {
          chordTrack.addNote({
            midi: this.noteToMidi(note),
            time: chord.start,
            duration: chord.duration,
            velocity: chord.velocity || 80
          });
        });
      }
    });
    
    // Add bass notes
    bass.forEach(bassNote => {
      bassTrack.addNote({
        midi: this.noteToMidi(bassNote.note),
        time: bassNote.start,
        duration: bassNote.duration,
        velocity: bassNote.velocity || 90
      });
    });
    
    // Add melody notes
    melody.forEach(melodyNote => {
      melodyTrack.addNote({
        midi: this.noteToMidi(melodyNote.note),
        time: melodyNote.start,
        duration: melodyNote.duration,
        velocity: melodyNote.velocity || 70
      });
    });
    
    return midi;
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
    const blob = new Blob([array], { type: 'audio/midi' });
    
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    
    return midi;
  }
}

export default MidiExporter;