# MIDI Organizer - Codex Handoff Documentation

## Project Status: 90% Complete ✅

### Working Features:
✅ **File Upload System**: Handles 3300+ MIDI files  
✅ **Google Drive Storage**: Unlimited cloud storage integrated  
✅ **MIDI Parsing**: Converts MIDI to chord/bass/melody data  
✅ **Audio Playback**: Web Audio synthesis works  
✅ **Key Detection**: Advanced music theory-based key analysis  
✅ **Admin Panel**: File management and statistics  

### 🚨 Critical Issue Remaining:
❌ **MIDI Export Blank**: Exported .mid files are empty/blank

---

## System Architecture

### Core Files:
- **`/src/App.jsx`** - Main React component (1100+ lines)
- **`/src/utils/MidiExporter.js`** - MIDI file creation (THE PROBLEM)
- **`/src/utils/MidiParser.js`** - MIDI file parsing  
- **`/src/utils/AdvancedMidiAnalyzer.js`** - Music separation algorithms
- **`/src/services/GoogleDriveStorage.js`** - Cloud storage integration

### Technology Stack:
- **React 18** with hooks
- **@tonejs/midi** for MIDI processing  
- **Tone.js** for audio synthesis
- **Google Drive API** for cloud storage
- **Tailwind CSS** for styling

---

## The MIDI Export Bug 🐛

### Problem:
- User uploads MIDI files ✅
- Files parse correctly showing chords/bass/melody ✅  
- Generate and playback work ✅
- **Export creates blank/empty MIDI files** ❌

### Debug Trail:
1. **Export function calls**: `App.jsx:577` → `midiExporter.exportMidi()`
2. **Console logs added**: Shows export data before calling MidiExporter
3. **MidiExporter has detailed logging**: `MidiExporter.js:8-130`  
4. **Fallback chord creation**: If no chords, creates C major chord
5. **Issue likely in**: `midi.toArray()` or file blob creation

### Key Code Locations:
```javascript
// App.jsx:577 - Export trigger
const handleExport = () => {
  midiExporter.current.exportMidi(chords, bass, melody, bpm, filename);
}

// MidiExporter.js:174 - Export method
exportMidi(chords, bass, melody, bpm, filename) {
  const midi = this.createProgression(chords, bass, melody, bpm);
  const array = midi.toArray(); // ← LIKELY ISSUE HERE
  const blob = new Blob([array], { type: 'audio/midi' });
}
```

---

## Data Structure

### Chord Format:
```javascript
{
  id: "abc123",
  name: "Cm", 
  notes: ["C4", "Eb4", "G4"],
  start: 0,
  duration: 1.0,
  velocity: 80
}
```

### Bass/Melody Format:
```javascript
{
  note: "C2",
  start: 0,
  duration: 0.5, 
  velocity: 90
}
```

---

## Debugging Strategy for Codex

### 1. Check Export Data Flow:
```bash
# Open browser console during export
# Look for these logs:
"Export data check: {chords: X, bass: Y, melody: Z}"
"Creating MIDI with: {chords: X, bass: Y, melody: Z, bpm: 120}"
"MIDI created with X total notes"
```

### 2. Test MIDI Creation:
```javascript
// Add to MidiExporter.js createProgression method
console.log('MIDI object before toArray:', midi);
console.log('MIDI tracks:', midi.tracks);
console.log('MIDI header:', midi.header);
```

### 3. Verify Note Conversion:
```javascript
// Check noteToMidi conversion
console.log('Note conversion test:', this.noteToMidi('C4')); // Should be 60
```

### 4. Test with Simple Data:
```javascript
// Force simple test chord in handleExport
const testChords = [{
  name: 'C',
  notes: ['C4', 'E4', 'G4'], 
  start: 0,
  duration: 1,
  velocity: 80
}];
```

---

## Google Drive Integration

### Setup Complete:
- OAuth 2.0 authentication ✅
- Auto-save on large uploads ✅  
- Credentials stored in localStorage ✅
- Fallback when localStorage full ✅

### Usage:
```javascript
// Check if connected
isDriveAuthenticated // boolean state

// Save progressions  
await driveStorage.saveProgressions(progressions);

// Load progressions
const data = await driveStorage.loadProgressions();
```

---

## File Upload System

### Handles Large Batches:
- **Auto-clearing**: Clears storage for batches >10 files
- **Ultra-compression**: Strips unnecessary data for storage  
- **Hybrid storage**: localStorage → Google Drive fallback
- **Real-time counters**: Updates UI as files process

### Upload Flow:
1. **File validation**: `.mid/.midi` files only
2. **Parsing**: Extract chords/bass/melody using dual parsers
3. **Key detection**: Advanced music theory analysis  
4. **Compression**: Strip data for storage efficiency
5. **Storage**: localStorage first, Google Drive fallback

---

## Quick Start for Codex

### 1. Run the app:
```bash
cd ~/simple-midi-organizer
npm run dev
# App runs at http://localhost:5173
```

### 2. Test export immediately:
- Upload any MIDI file
- Click generate (should work)
- Click export (creates blank file)
- Check browser console for logs

### 3. Focus on MidiExporter.js:
- Line 174: `exportMidi()` method
- Line 176: `midi.toArray()` call  
- Line 8: `createProgression()` method
- Line 174-189: File blob creation

### 4. Common fixes to try:
- Check `@tonejs/midi` version compatibility
- Verify MIDI file type/encoding
- Test with different browsers
- Check blob MIME type
- Validate note data format

---

## Expected Behavior

### Working Export Should:
1. Generate valid .mid file download
2. File should be >0 bytes
3. File should play in DAW/media player  
4. Should contain chord progression from app

### Current Broken Behavior:
1. Export triggers download ✅
2. File downloads with correct name ✅  
3. **File is 0 bytes or blank** ❌
4. **Won't play in any software** ❌

---

## Contact & Context

- **User needs**: Working MIDI export for 25,000+ files
- **Priority**: HIGH - everything else works perfectly
- **Tech level**: Intermediate - can follow debugging instructions
- **Environment**: macOS, Chrome browser, localhost development

The MIDI export is the ONLY remaining blocker. Once fixed, this becomes a fully functional MIDI organizer with cloud storage for massive libraries.

## Files Modified Today:
- `App.jsx`: Storage fixes, export debugging  
- `MidiParser.js`: Better parsing, key detection
- `MidiExporter.js`: Enhanced logging, fallbacks
- `GoogleDriveStorage.js`: Modern OAuth implementation

**Focus Area**: MidiExporter.js export method - the MIDI binary creation is broken.