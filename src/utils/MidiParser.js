import { parseMidi } from 'midi-parser-js';
import { Midi } from '@tonejs/midi';

class MidiParser {
  constructor() {
    this.uploadedProgressions = [];
  }

  async parseFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      
      reader.onload = async (e) => {
        try {
          const arrayBuffer = e.target.result;
          const midi = new Midi(arrayBuffer);
          
          const progression = {
            filename: file.name,
            chords: [],
            bass: [],
            melody: [],
            bpm: midi.header.tempos[0]?.bpm || 120,
            key: 'C', // Will be detected or set manually
            duration: midi.duration
          };
          
          // Parse tracks
          midi.tracks.forEach((track, trackIndex) => {
            const notes = track.notes.map(note => ({
              id: Math.random(),
              note: note.name,
              start: note.time,
              duration: note.duration,
              velocity: Math.round(note.velocity * 127)
            }));
            
            // Classify tracks based on pitch range or track name
            const avgPitch = notes.reduce((sum, note) => sum + note.midi, 0) / notes.length;
            
            if (track.name.toLowerCase().includes('chord') || avgPitch > 48 && avgPitch < 72) {
              // Convert individual notes to chords
              progression.chords = this.groupNotesToChords(notes);
            } else if (track.name.toLowerCase().includes('bass') || avgPitch < 48) {
              progression.bass = notes;
            } else if (track.name.toLowerCase().includes('melody') || avgPitch > 72) {
              progression.melody = notes;
            } else {
              // Default to chords for unknown tracks
              progression.chords = progression.chords.concat(this.groupNotesToChords(notes));
            }
          });
          
          resolve(progression);
        } catch (error) {
          reject(error);
        }
      };
      
      reader.onerror = reject;
      reader.readAsArrayBuffer(file);
    });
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