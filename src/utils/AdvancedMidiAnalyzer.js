class AdvancedMidiAnalyzer {
  constructor() {
    this.noteFrequencies = {
      'C': 16.35, 'C#': 17.32, 'Db': 17.32, 'D': 18.35, 'D#': 19.45, 'Eb': 19.45,
      'E': 20.60, 'F': 21.83, 'F#': 23.12, 'Gb': 23.12, 'G': 24.50, 'G#': 25.96,
      'Ab': 25.96, 'A': 27.50, 'A#': 29.14, 'Bb': 29.14, 'B': 30.87
    };
  }

  // Advanced separation using multiple algorithms
  separateMelodyBassChords(midiData) {
    const tracks = midiData.tracks || [];
    const allNotes = this.extractAllNotes(tracks);
    
    // Apply multiple separation algorithms
    const pitchSeparated = this.separateByPitchRange(allNotes);
    const rhythmAnalyzed = this.analyzeRhythmicPatterns(allNotes);
    const harmonyAnalyzed = this.analyzeHarmonicContent(allNotes);
    const voiceLeading = this.analyzeVoiceLeading(allNotes);
    
    // Combine results with weighted confidence scores
    const finalSeparation = this.combineAnalysis({
      pitch: pitchSeparated,
      rhythm: rhythmAnalyzed,
      harmony: harmonyAnalyzed,
      voiceLeading: voiceLeading
    });
    
    return finalSeparation;
  }

  extractAllNotes(tracks) {
    const notes = [];
    
    tracks.forEach((track, trackIndex) => {
      track.notes?.forEach(note => {
        notes.push({
          ...note,
          trackIndex,
          trackName: track.name || `Track ${trackIndex}`,
          midi: this.noteNameToMidi(note.name),
          pitch: this.getMidiPitch(note.name),
          octave: this.getOctave(note.name)
        });
      });
    });
    
    return notes.sort((a, b) => a.time - b.time);
  }

  // Method 1: Advanced Pitch Range Analysis
  separateByPitchRange(notes) {
    const bass = [];
    const chords = [];
    const melody = [];
    
    notes.forEach(note => {
      const midi = note.midi || this.noteNameToMidi(note.name);
      
      // Dynamic bass range (adapts to the lowest notes in the piece)
      const lowestNote = Math.min(...notes.map(n => n.midi || this.noteNameToMidi(n.name)));
      const bassThreshold = Math.max(lowestNote + 24, 48); // C3 or lowest + 2 octaves
      
      // Dynamic melody range (adapts to the highest notes)
      const highestNote = Math.max(...notes.map(n => n.midi || this.noteNameToMidi(n.name)));
      const melodyThreshold = Math.min(highestNote - 12, 72); // C5 or highest - 1 octave
      
      if (midi <= bassThreshold) {
        bass.push({ ...note, confidence: 0.8, reason: 'pitch_range' });
      } else if (midi >= melodyThreshold) {
        melody.push({ ...note, confidence: 0.8, reason: 'pitch_range' });
      } else {
        chords.push({ ...note, confidence: 0.6, reason: 'pitch_range' });
      }
    });
    
    return { bass, chords, melody };
  }

  // Method 2: Rhythmic Pattern Analysis
  analyzeRhythmicPatterns(notes) {
    const bass = [];
    const chords = [];
    const melody = [];
    
    // Group notes by time windows
    const timeGroups = this.groupNotesByTime(notes, 0.1); // 100ms window
    
    timeGroups.forEach(group => {
      const groupNotes = group.notes;
      
      if (groupNotes.length === 1) {
        // Single note - likely bass or melody
        const note = groupNotes[0];
        const midi = note.midi || this.noteNameToMidi(note.name);
        
        if (midi < 60) { // Below middle C
          bass.push({ ...note, confidence: 0.7, reason: 'single_low_note' });
        } else {
          melody.push({ ...note, confidence: 0.7, reason: 'single_high_note' });
        }
      } else if (groupNotes.length >= 3) {
        // Multiple simultaneous notes - likely chords
        groupNotes.forEach(note => {
          chords.push({ ...note, confidence: 0.8, reason: 'simultaneous_notes' });
        });
      } else {
        // Two notes - could be interval or bass + melody
        const sortedNotes = groupNotes.sort((a, b) => 
          (a.midi || this.noteNameToMidi(a.name)) - (b.midi || this.noteNameToMidi(b.name))
        );
        
        bass.push({ ...sortedNotes[0], confidence: 0.6, reason: 'lower_of_pair' });
        melody.push({ ...sortedNotes[1], confidence: 0.6, reason: 'higher_of_pair' });
      }
    });
    
    return { bass, chords, melody };
  }

  // Method 3: Harmonic Content Analysis
  analyzeHarmonicContent(notes) {
    const bass = [];
    const chords = [];
    const melody = [];
    
    // Analyze harmonic intervals and chord structures
    const timeWindows = this.createTimeWindows(notes, 0.5); // 500ms windows
    
    timeWindows.forEach(window => {
      const windowNotes = window.notes;
      const harmonicAnalysis = this.analyzeHarmonicIntervals(windowNotes);
      
      windowNotes.forEach(note => {
        const midi = note.midi || this.noteNameToMidi(note.name);
        
        // Check if note forms strong harmonic intervals (3rds, 5ths, 7ths)
        const hasStrongHarmony = this.hasStrongHarmonicRelationship(note, windowNotes);
        
        if (hasStrongHarmony && windowNotes.length >= 3) {
          chords.push({ ...note, confidence: 0.9, reason: 'harmonic_relationship' });
        } else if (midi < 55 && this.isLikelyRootNote(note, windowNotes)) {
          bass.push({ ...note, confidence: 0.8, reason: 'harmonic_root' });
        } else if (this.isLikelyMelodyNote(note, windowNotes)) {
          melody.push({ ...note, confidence: 0.7, reason: 'melodic_movement' });
        } else {
          // Default classification based on pitch
          if (midi < 60) bass.push({ ...note, confidence: 0.5, reason: 'default_low' });
          else melody.push({ ...note, confidence: 0.5, reason: 'default_high' });
        }
      });
    });
    
    return { bass, chords, melody };
  }

  // Method 4: Voice Leading Analysis
  analyzeVoiceLeading(notes) {
    const bass = [];
    const chords = [];
    const melody = [];
    
    // Track voice continuity and melodic motion
    const voices = this.identifyVoices(notes);
    
    voices.forEach((voice, voiceIndex) => {
      const avgPitch = voice.reduce((sum, note) => sum + (note.midi || this.noteNameToMidi(note.name)), 0) / voice.length;
      const melodicMotion = this.calculateMelodicMotion(voice);
      
      voice.forEach(note => {
        if (avgPitch < 55 && melodicMotion < 3) {
          // Low pitch with small intervals = bass
          bass.push({ ...note, confidence: 0.9, reason: 'voice_leading_bass' });
        } else if (melodicMotion > 6 && avgPitch > 65) {
          // High pitch with large melodic motion = melody
          melody.push({ ...note, confidence: 0.9, reason: 'voice_leading_melody' });
        } else {
          // Medium pitch with moderate motion = chords/harmony
          chords.push({ ...note, confidence: 0.7, reason: 'voice_leading_harmony' });
        }
      });
    });
    
    return { bass, chords, melody };
  }

  // Combine multiple analysis results with weighted confidence
  combineAnalysis(analyses) {
    const bass = [];
    const chords = [];
    const melody = [];
    
    // Create note maps for efficient lookup
    const allNotes = new Map();
    
    Object.values(analyses).forEach(analysis => {
      ['bass', 'chords', 'melody'].forEach(category => {
        analysis[category].forEach(note => {
          const key = `${note.time}_${note.name}_${note.trackIndex}`;
          if (!allNotes.has(key)) {
            allNotes.set(key, { note, votes: { bass: 0, chords: 0, melody: 0 } });
          }
          allNotes.get(key).votes[category] += note.confidence || 0.5;
        });
      });
    });
    
    // Determine final classification based on weighted votes
    allNotes.forEach(({ note, votes }) => {
      const maxVote = Math.max(votes.bass, votes.chords, votes.melody);
      const totalVotes = votes.bass + votes.chords + votes.melody;
      const confidence = maxVote / totalVotes;
      
      const finalNote = { 
        ...note, 
        confidence: confidence.toFixed(2),
        votes: votes
      };
      
      if (votes.bass === maxVote) {
        bass.push(finalNote);
      } else if (votes.chords === maxVote) {
        chords.push(finalNote);
      } else {
        melody.push(finalNote);
      }
    });
    
    return {
      bass: bass.sort((a, b) => a.time - b.time),
      chords: this.groupChords(chords.sort((a, b) => a.time - b.time)),
      melody: melody.sort((a, b) => a.time - b.time)
    };
  }

  // Helper methods
  noteNameToMidi(noteName) {
    const noteMap = { 'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'F': 5, 'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11 };
    const match = noteName.match(/([A-G][#b]?)(\d+)/);
    if (!match) return 60; // Default to middle C
    const [, note, octave] = match;
    return noteMap[note] + (parseInt(octave) + 1) * 12;
  }

  getMidiPitch(noteName) {
    return this.noteNameToMidi(noteName) % 12;
  }

  getOctave(noteName) {
    const match = noteName.match(/\d+/);
    return match ? parseInt(match[0]) : 4;
  }

  groupNotesByTime(notes, threshold) {
    const groups = [];
    let currentGroup = { time: 0, notes: [] };
    
    notes.forEach(note => {
      if (Math.abs(note.time - currentGroup.time) <= threshold && currentGroup.notes.length > 0) {
        currentGroup.notes.push(note);
      } else {
        if (currentGroup.notes.length > 0) groups.push(currentGroup);
        currentGroup = { time: note.time, notes: [note] };
      }
    });
    
    if (currentGroup.notes.length > 0) groups.push(currentGroup);
    return groups;
  }

  createTimeWindows(notes, windowSize) {
    const windows = [];
    const maxTime = Math.max(...notes.map(n => n.time));
    
    for (let time = 0; time <= maxTime; time += windowSize / 2) { // 50% overlap
      const windowNotes = notes.filter(note => 
        note.time >= time && note.time < time + windowSize
      );
      if (windowNotes.length > 0) {
        windows.push({ startTime: time, endTime: time + windowSize, notes: windowNotes });
      }
    }
    
    return windows;
  }

  hasStrongHarmonicRelationship(note, contextNotes) {
    const noteMidi = note.midi || this.noteNameToMidi(note.name);
    const strongIntervals = [3, 4, 7, 9]; // Major 3rd, Perfect 4th, Perfect 5th, Major 7th
    
    return contextNotes.some(otherNote => {
      if (otherNote === note) return false;
      const otherMidi = otherNote.midi || this.noteNameToMidi(otherNote.name);
      const interval = Math.abs(noteMidi - otherMidi) % 12;
      return strongIntervals.includes(interval);
    });
  }

  isLikelyRootNote(note, contextNotes) {
    const noteMidi = note.midi || this.noteNameToMidi(note.name);
    const isLowest = contextNotes.every(other => 
      (other.midi || this.noteNameToMidi(other.name)) >= noteMidi
    );
    return isLowest && contextNotes.length >= 2;
  }

  isLikelyMelodyNote(note, contextNotes) {
    const noteMidi = note.midi || this.noteNameToMidi(note.name);
    const isHighest = contextNotes.every(other => 
      (other.midi || this.noteNameToMidi(other.name)) <= noteMidi
    );
    return isHighest || contextNotes.length === 1;
  }

  identifyVoices(notes) {
    // Simple voice separation based on pitch continuity
    const voices = [];
    const tolerance = 12; // 1 octave tolerance for voice continuity
    
    notes.forEach(note => {
      const noteMidi = note.midi || this.noteNameToMidi(note.name);
      let assignedToVoice = false;
      
      for (let voice of voices) {
        const lastNote = voice[voice.length - 1];
        const lastMidi = lastNote.midi || this.noteNameToMidi(lastNote.name);
        
        if (Math.abs(noteMidi - lastMidi) <= tolerance && 
            Math.abs(note.time - lastNote.time) < 2) { // Within 2 seconds
          voice.push(note);
          assignedToVoice = true;
          break;
        }
      }
      
      if (!assignedToVoice) {
        voices.push([note]);
      }
    });
    
    return voices;
  }

  calculateMelodicMotion(voice) {
    if (voice.length < 2) return 0;
    
    let totalMotion = 0;
    for (let i = 1; i < voice.length; i++) {
      const prev = voice[i-1].midi || this.noteNameToMidi(voice[i-1].name);
      const curr = voice[i].midi || this.noteNameToMidi(voice[i].name);
      totalMotion += Math.abs(curr - prev);
    }
    
    return totalMotion / (voice.length - 1);
  }

  groupChords(chordNotes) {
    // Group simultaneous notes into chord objects
    const chords = [];
    const timeThreshold = 0.1;
    
    chordNotes.forEach(note => {
      const existingChord = chords.find(chord => 
        Math.abs(chord.start - note.time) < timeThreshold
      );
      
      if (existingChord) {
        existingChord.notes.push(note.name);
        existingChord.velocity = Math.max(existingChord.velocity, note.velocity || 80);
      } else {
        chords.push({
          id: Math.random().toString(36),
          name: this.identifyChordName([note.name]),
          notes: [note.name],
          start: note.time,
          duration: note.duration || 0.5,
          velocity: note.velocity || 80,
          confidence: note.confidence
        });
      }
    });
    
    // Update chord names based on all notes
    chords.forEach(chord => {
      chord.name = this.identifyChordName(chord.notes);
    });
    
    return chords;
  }

  identifyChordName(notes) {
    if (notes.length === 1) return notes[0].replace(/\d+/, '');
    if (notes.length === 0) return 'N/A';
    
    // Simple chord identification - could be more sophisticated
    const root = notes[0].replace(/\d+/, '');
    if (notes.length >= 3) return root + 'm'; // Default to minor
    return root;
  }
}

export default AdvancedMidiAnalyzer;