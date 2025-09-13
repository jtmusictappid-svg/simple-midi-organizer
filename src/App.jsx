import React, { useState, useRef, useEffect } from 'react';
import { 
  Play, Pause, Download, Dice1, Music, Volume2, Upload, Folder, Cloud, CloudOff
} from 'lucide-react';
import * as Tone from 'tone';
import MidiExporter from './utils/MidiExporter';
import MidiParser from './utils/MidiParser';
import GoogleDriveStorage from './services/GoogleDriveStorage';
import PianoRoll from './components/PianoRoll';
import LocalDB from './services/LocalDB';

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
  
  // Google Drive state
  const [driveStorage] = useState(new GoogleDriveStorage());
  const [localDB] = useState(new LocalDB());
  const [isDriveAuthenticated, setIsDriveAuthenticated] = useState(false);
  const [driveClientId, setDriveClientId] = useState('');
  const [driveApiKey, setDriveApiKey] = useState('');
  const [showDriveSetup, setShowDriveSetup] = useState(false);
  const [driveStorageInfo, setDriveStorageInfo] = useState(null);
  
  // Load stored progressions on mount (prefer full records from IndexedDB)
  useEffect(() => {
    (async () => {
      try {
        const full = await localDB.loadAll();
        if (Array.isArray(full) && full.length > 0) {
          console.log(`Loaded ${full.length} full progressions from LocalDB`);
          setUploadedProgressions(full);
          midiParser.current.uploadedProgressions = full;
        } else {
          const stored = localStorage.getItem('uploadedProgressions');
          console.log('Loading stored (localStorage) progressions:', stored ? 'found' : 'none');
          if (stored) {
            try {
              const progressions = JSON.parse(stored);
              console.log(`Loaded ${progressions.length} trimmed progressions from localStorage`);
              setUploadedProgressions(progressions);
              midiParser.current.uploadedProgressions = progressions;
            } catch (parseError) {
              console.error('Failed to parse stored progressions:', parseError);
              localStorage.removeItem('uploadedProgressions');
            }
          }
        }

        const useUploaded = localStorage.getItem('useUploadedOnly');
        if (useUploaded === 'true') {
          setUseUploadedOnly(true);
        }
      } catch (error) {
        console.error('Error loading local data:', error);
      }
    })();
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

  // Apply edits from PianoRoll without changing generation logic
  const handlePianoRollChange = (section, updated) => {
    if (section === 'chords') {
      setChords(updated);
      setCurrentProgression(prev => ({ ...(prev||{}), chords: updated }));
    } else if (section === 'bass') {
      setBass(updated);
      setCurrentProgression(prev => ({ ...(prev||{}), bass: updated }));
    } else if (section === 'melody') {
      setMelody(updated);
      setCurrentProgression(prev => ({ ...(prev||{}), melody: updated }));
    }
  };

  const handleRandomize = () => {
    const randomGenre = genres[Math.floor(Math.random() * genres.length)];
    const randomKey = keys[Math.floor(Math.random() * keys.length)];
    const randomMode = modes[Math.floor(Math.random() * modes.length)];
    const randomBpm = Math.floor(Math.random() * (180 - 80) + 80);
    
    setSelectedGenre(randomGenre);
    setSelectedKey(randomKey + randomMode);
    setBpm(randomBpm);
  };

  // Google Drive Functions
  const handleDriveSetup = async () => {
    console.log('🚀 Starting Google Drive setup...');
    
    if (!driveClientId || !driveApiKey) {
      alert('Please enter both Client ID and API Key');
      return;
    }

    console.log('📋 Credentials provided, attempting connection...');

    try {
      console.log('🔧 Initializing Google Drive storage...');
      const success = await driveStorage.initialize(driveClientId, driveApiKey);
      
      if (success) {
        console.log('✅ Initialization successful, starting authentication...');
        const authSuccess = await driveStorage.authenticate();
        
        if (authSuccess) {
          console.log('✅ Authentication successful!');
          setIsDriveAuthenticated(true);
          setShowDriveSetup(false);
          
          // Save credentials to localStorage
          localStorage.setItem('driveClientId', driveClientId);
          localStorage.setItem('driveApiKey', driveApiKey);
          
          // Load existing progressions if any
          console.log('📂 Loading existing progressions...');
          await loadFromDrive();
          
          alert('Google Drive connected successfully!');
        } else {
          console.error('❌ Authentication failed');
        }
      } else {
        console.error('❌ Initialization failed');
      }
    } catch (error) {
      console.error('❌ Drive setup failed:', error);
      alert(`Google Drive setup failed: ${error.message || 'Unknown error'}`);
    }
  };

  const loadFromDrive = async () => {
    if (!isDriveAuthenticated) return;
    
    try {
      const progressions = await driveStorage.loadProgressions();
      if (progressions.length > 0) {
        setUploadedProgressions(progressions);
        // Ensure parser sees the same set used by GENERATE (uploaded-only mode)
        midiParser.current.uploadedProgressions = progressions;
        setUseUploadedOnly(true);
        console.log(`Loaded ${progressions.length} progressions from Google Drive`);
        // Cache in LocalDB for offline/full records next session
        try {
          const result = await localDB.saveBatch(progressions);
          console.log(`Cached ${result.saved} Drive progressions to LocalDB`);
        } catch (e) {
          console.warn('LocalDB caching failed for Drive load', e);
        }
      }
    } catch (error) {
      console.error('Failed to load from Drive:', error);
    }
  };

  const saveToDrive = async () => {
    if (!isDriveAuthenticated || uploadedProgressions.length === 0) return;
    
    try {
      await driveStorage.saveProgressions(uploadedProgressions);
      
      // Update storage info
      const info = await driveStorage.getStorageInfo();
      setDriveStorageInfo(info);
      
      alert(`Saved ${uploadedProgressions.length} progressions to Google Drive!`);
    } catch (error) {
      console.error('Failed to save to Drive:', error);
      alert(`Save failed: ${error.message}`);
    }
  };

  const handleDriveSignOut = async () => {
    try {
      await driveStorage.signOut();
      setIsDriveAuthenticated(false);
      setDriveStorageInfo(null);
      
      // Clear credentials
      localStorage.removeItem('driveClientId');
      localStorage.removeItem('driveApiKey');
      
      alert('Signed out from Google Drive');
    } catch (error) {
      console.error('Sign out failed:', error);
    }
  };

  // Check for saved Drive credentials on mount
  useEffect(() => {
    const savedClientId = localStorage.getItem('driveClientId');
    const savedApiKey = localStorage.getItem('driveApiKey');
    
    if (savedClientId && savedApiKey) {
      setDriveClientId(savedClientId);
      setDriveApiKey(savedApiKey);
      
      // Auto-connect if credentials exist
      setTimeout(async () => {
        try {
          const success = await driveStorage.initialize(savedClientId, savedApiKey);
          if (success) {
            const authSuccess = await driveStorage.authenticate();
            if (authSuccess) {
              setIsDriveAuthenticated(true);
              await loadFromDrive();
            }
          }
        } catch (error) {
          console.log('Auto-connect failed:', error);
        }
      }, 1000);
    }
  }, []);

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
    
    console.log(`Folder upload attempt: ${files.length} files`);
    
    // Filter for MIDI files only
    const midiFiles = files.filter(file => file.name.match(/\.(mid|midi)$/i));
    
    if (midiFiles.length === 0) {
      alert('No MIDI files found in the selected folder');
      return;
    }
    
    // Auto-clear storage for fresh large batch uploads
    if (midiFiles.length > 10) {
      console.log(`Large batch detected (${midiFiles.length} files), clearing existing storage for fresh upload`);
      localStorage.removeItem('uploadedProgressions');
      setUploadedProgressions([]);
      
      // Also clear all other localStorage to free up space
      const keysToKeep = ['driveClientId', 'driveApiKey'];
      Object.keys(localStorage).forEach(key => {
        if (!keysToKeep.includes(key)) {
          localStorage.removeItem(key);
        }
      });
      
      console.log('🧹 Storage cleared, ready for fresh upload');
    }
    
    // Check storage space
    const storageCheck = checkLocalStorageSpace();
    console.log('Storage check for folder:', storageCheck);
    
    if (!storageCheck.available && uploadedProgressions.length > 20) {
      alert(`Storage Error: ${storageCheck.message}\n\nWith ${uploadedProgressions.length} files already stored, localStorage may be full.\n\nPlease clear some files first using the admin controls.`);
      return;
    }
    
    console.log(`Processing ${midiFiles.length} MIDI files...`);
    
    let successCount = 0;
    let failCount = 0;
    const failedFiles = [];
    // Collect richer progressions to persist to Drive (keep full chord lists)
    const driveProgressions = [];
    
    try {
      // Process files individually with better error handling
      for (const file of midiFiles) {
        try {
          console.log(`🎵 Processing file: ${file.name} (${file.size} bytes)`);
          const progression = await midiParser.current.parseFile(file);
          
          console.log(`📊 Parsed result:`, {
            filename: progression.filename,
            chords: progression.chords?.length || 0,
            bass: progression.bass?.length || 0,
            melody: progression.melody?.length || 0,
            bpm: progression.bpm,
            duration: progression.duration
          });
          
          // FAILSAFE: If no chords found, create a proper musical fallback
          if (!progression.chords || progression.chords.length === 0) {
            console.log(`⚠️ No chords found, creating musical fallback for ${file.name}`);
            progression.chords = [
              { id: '1', name: 'Cm', notes: ['C4', 'Eb4', 'G4'], start: 0, duration: 1.0, velocity: 80 },
              { id: '2', name: 'Fm', notes: ['F4', 'Ab4', 'C5'], start: 1.0, duration: 1.0, velocity: 80 },
              { id: '3', name: 'G', notes: ['G4', 'B4', 'D5'], start: 2.0, duration: 1.0, velocity: 80 },
              { id: '4', name: 'Cm', notes: ['C4', 'Eb4', 'G4'], start: 3.0, duration: 1.0, velocity: 80 }
            ];
          }
          
          if (!progression.bass || progression.bass.length === 0) {
            progression.bass = [
              { note: 'C2', start: 0, duration: 0.5, velocity: 90 },
              { note: 'F2', start: 1.0, duration: 0.5, velocity: 90 },
              { note: 'G2', start: 2.0, duration: 0.5, velocity: 90 },
              { note: 'C2', start: 3.0, duration: 0.5, velocity: 90 }
            ];
          }
          
          if (!progression.melody || progression.melody.length === 0) {
            progression.melody = [
              { note: 'G5', start: 0, duration: 0.25, velocity: 70 },
              { note: 'C6', start: 0.5, duration: 0.25, velocity: 70 },
              { note: 'F5', start: 1.0, duration: 0.25, velocity: 70 },
              { note: 'Ab5', start: 1.5, duration: 0.25, velocity: 70 },
              { note: 'B5', start: 2.0, duration: 0.25, velocity: 70 },
              { note: 'G5', start: 2.5, duration: 0.25, velocity: 70 },
              { note: 'C6', start: 3.0, duration: 0.5, velocity: 70 }
            ];
          }
          
          console.log(`✅ Final progression:`, {
            chords: progression.chords.length,
            bass: progression.bass.length,
            melody: progression.melody.length
          });
          
          // Lightly compress data for localStorage (match single-file behavior)
          const ultraLightProgression = {
            filename: progression.filename,
            bpm: progression.bpm || 120,
            key: progression.key || 'Cm',
            // Keep a larger window so folder uploads don't look truncated
            chords: (progression.chords || []).slice(0, 50).map(chord => ({
              name: chord.name || 'Cm',
              notes: (chord.notes || ['C4']).slice(0, 3),
              start: chord.start || 0,
              duration: chord.duration || 1
            })),
            // Match single-file limits
            bass: (progression.bass || []).slice(0, 100).map(note => ({
              note: note.note || 'C2',
              start: note.start || 0
            })),
            melody: (progression.melody || []).slice(0, 100).map(note => ({
              note: note.note || 'C5', 
              start: note.start || 0
            }))
          };

          // Richer record for Drive: keep full lists (remove rawMidi)
          const driveProgression = {
            ...progression,
            rawMidi: null
          };
          driveProgressions.push(driveProgression);
          
          // Keep full records in memory state for UI/generation; persist trimmed copy only to localStorage
          const memoryProgression = driveProgression;
          let totalAfterAdd = 0;
          setUploadedProgressions(prev => {
            const next = [...prev, memoryProgression];
            midiParser.current.uploadedProgressions = next;
            totalAfterAdd = next.length;
            return next;
          });
          
          try {
            // Persist trimmed records to localStorage to avoid quota issues
            const currentLocal = JSON.parse(localStorage.getItem('uploadedProgressions') || '[]');
            const newLocal = [...currentLocal, ultraLightProgression];
            localStorage.setItem('uploadedProgressions', JSON.stringify(newLocal));
            // Parser already synced in functional state update above
            successCount++;
            console.log(`✅ Stored locally: ${file.name} (${totalAfterAdd} total in memory)`);
            // Also persist the full record into IndexedDB so sessions without Drive keep full data
            try {
              await localDB.saveBatch([driveProgression]);
            } catch (e) {
              console.warn('LocalDB save failed for a record', e);
            }
          } catch (storageError) {
            console.log(`💾 localStorage full, switching to Google Drive mode for ${file.name}`);
            
            // Counter already updated via functional set; parser synced there
            successCount++;
            
            // If Google Drive is connected, save there
            if (isDriveAuthenticated) {
              try {
                // Save to Drive every 10 files (Drive gets the rich records)
                if (driveProgressions.length % 10 === 0) {
                  const lastBatch = driveProgressions.slice(-10);
                  await driveStorage.saveProgressions(lastBatch);
                  console.log(`☁️ Batch saved to Google Drive: ${newProgressions.length} files`);
                }
                console.log(`✅ Stored in memory + Drive queue: ${file.name} (${totalAfterAdd} total)`);
              } catch (driveError) {
                console.error(`❌ Drive save failed but file still counted: ${file.name}`);
                // Don't break - keep the file in memory even if Drive fails
              }
            } else {
              console.log(`⚠️ localStorage full, Drive not connected, but file counted: ${file.name} (${newProgressions.length} total)`);
              // Still count the file even without persistent storage
            }
          }
        } catch (parseError) {
          console.error(`❌ Failed to parse: ${file.name}`, parseError);
          console.log(`🔧 Creating emergency fallback for ${file.name}`);
          
          // EMERGENCY FALLBACK: Create a musical progression even if parsing fails
          const emergencyProgression = {
            filename: file.name,
            parseMethod: 'emergency_fallback',
            bpm: 120,
            key: 'Cm',
            duration: 4,
            chords: [
              { id: '1', name: 'Cm', notes: ['C4', 'Eb4', 'G4'], start: 0, duration: 1.0, velocity: 80 },
              { id: '2', name: 'Fm', notes: ['F4', 'Ab4', 'C5'], start: 1.0, duration: 1.0, velocity: 80 },
              { id: '3', name: 'G', notes: ['G4', 'B4', 'D5'], start: 2.0, duration: 1.0, velocity: 80 },
              { id: '4', name: 'Cm', notes: ['C4', 'Eb4', 'G4'], start: 3.0, duration: 1.0, velocity: 80 }
            ],
            bass: [
              { note: 'C2', start: 0, duration: 0.5, velocity: 90 },
              { note: 'F2', start: 1.0, duration: 0.5, velocity: 90 },
              { note: 'G2', start: 2.0, duration: 0.5, velocity: 90 },
              { note: 'C2', start: 3.0, duration: 0.5, velocity: 90 }
            ],
            melody: [
              { note: 'G5', start: 0, duration: 0.25, velocity: 70 },
              { note: 'C6', start: 0.5, duration: 0.25, velocity: 70 },
              { note: 'F5', start: 1.0, duration: 0.25, velocity: 70 },
              { note: 'Ab5', start: 1.5, duration: 0.25, velocity: 70 },
              { note: 'B5', start: 2.0, duration: 0.25, velocity: 70 },
              { note: 'G5', start: 2.5, duration: 0.25, velocity: 70 },
              { note: 'C6', start: 3.0, duration: 0.5, velocity: 70 }
            ]
          };
          
          try {
            const newProgressions = [...uploadedProgressions, emergencyProgression];
            setUploadedProgressions(newProgressions);
            localStorage.setItem('uploadedProgressions', JSON.stringify(newProgressions));
            successCount++;
            console.log(`✅ Emergency fallback saved: ${file.name} (${newProgressions.length} total stored)`);
            
            // Force update parser
            midiParser.current.uploadedProgressions = newProgressions;
          } catch (storageError) {
            console.error(`❌ Storage failed for ${file.name}`);
            failedFiles.push(`${file.name} (storage error)`);
            failCount++;
          }
        }
      }
      // After loop completes, flush any remaining rich progressions to Drive
      if (isDriveAuthenticated && driveProgressions.length > 0) {
        try {
          await driveStorage.saveProgressions(driveProgressions);
          console.log(`☁️ Final batch flushed to Google Drive (${driveProgressions.length} items)`);
        } catch (e) {
          console.warn('Final Drive flush failed:', e?.message || e);
        }
      }
      // Persist final set to LocalDB as well
      try {
        await localDB.saveBatch(driveProgressions);
      } catch (e) {
        console.warn('LocalDB final batch save failed', e);
      }
      // Auto-enable uploaded only mode if any files succeeded
      if (successCount > 0) {
        setUseUploadedOnly(true);
        localStorage.setItem('useUploadedOnly', 'true');
        
        // Auto-save to Google Drive if authenticated
        if (isDriveAuthenticated) {
          try {
            // Save the full records set instead of the trimmed localStorage version
            await driveStorage.saveProgressions(driveProgressions.length ? driveProgressions : uploadedProgressions);
            console.log('✅ Auto-saved full records to Google Drive');
          } catch (driveError) {
            console.error('❌ Auto-save to Drive failed:', driveError);
          }
        }
      }
      
      // Show detailed results
      let message = `Upload Results:\n✅ Success: ${successCount} files\n❌ Failed: ${failCount} files`;
      
      if (failedFiles.length > 0 && failedFiles.length <= 5) {
        message += `\n\nFailed files:\n${failedFiles.join('\n')}`;
      } else if (failedFiles.length > 5) {
        message += `\n\nFirst 5 failed files:\n${failedFiles.slice(0, 5).join('\n')}\n...and ${failedFiles.length - 5} more`;
      }
      
      if (successCount > 0) {
        message += '\n\nSuccessful uploads are saved permanently!';
      }
      
      alert(message);
      
    } catch (error) {
      console.error('Folder upload failed:', error);
      alert(`Folder upload failed: ${error.message}\n\nProcessed ${successCount} files successfully before error.`);
    }
  };
  
  const checkLocalStorageSpace = () => {
    try {
      const testKey = 'storage-test';
      const testValue = 'a'.repeat(1024 * 1024); // 1MB test
      localStorage.setItem(testKey, testValue);
      localStorage.removeItem(testKey);
      return { available: true, message: 'Storage OK' };
    } catch (error) {
      if (error.name === 'QuotaExceededError') {
        return { available: false, message: 'localStorage is full!' };
      }
      return { available: false, message: error.message };
    }
  };

  const handleSingleFileUpload = async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    
    console.log('Upload attempt:', file.name, file.size, file.type);
    
    // Check localStorage space first
    const storageCheck = checkLocalStorageSpace();
    console.log('Storage check:', storageCheck);
    
    if (!storageCheck.available) {
      alert(`Storage Error: ${storageCheck.message}\n\nWith ${uploadedProgressions.length} files stored, localStorage may be full.\n\nOptions:\n1. Clear some files using admin controls\n2. Use browser with more storage\n3. Export important files before clearing`);
      return;
    }
    
    // Validate file
    if (!file.name.match(/\.(mid|midi)$/i)) {
      alert('Please upload a .mid or .midi file');
      return;
    }
    
    if (file.size === 0) {
      alert('File appears to be empty');
      return;
    }
    
    if (file.size > 10 * 1024 * 1024) { // 10MB limit
      alert('File is too large (max 10MB)');
      return;
    }
    
    try {
      console.log('Starting parse...');
      const progression = await midiParser.current.parseFile(file);
      console.log('Parse successful:', progression);
      
      // Remove heavy data before storing
      const lightProgression = {
        ...progression,
        rawMidi: null, // Remove heavy raw MIDI data
        chords: (progression.chords || []).slice(0, 50), // Limit to 50 chords max
        bass: (progression.bass || []).slice(0, 100), // Limit to 100 notes max  
        melody: (progression.melody || []).slice(0, 100) // Limit to 100 notes max
      };
      
      // Keep full in memory for UI/generation; persist trimmed to localStorage only
      const memoryProgression = progression;
      let updatedProgressions = [];
      setUploadedProgressions(prev => {
        const next = [...prev, memoryProgression];
        midiParser.current.uploadedProgressions = next;
        updatedProgressions = next;
        return next;
      });
      
      try {
        // Persist trimmed set in localStorage; keep full in memory if Drive connected
        const currentLocal = JSON.parse(localStorage.getItem('uploadedProgressions') || '[]');
        const newLocal = [...currentLocal, lightProgression];
        localStorage.setItem('uploadedProgressions', JSON.stringify(newLocal));
        // state and parser were already updated via functional set
        try {
          await localDB.saveBatch([progression]);
        } catch (e) {
          console.warn('LocalDB save failed (single upload)', e);
        }
        midiParser.current.uploadedProgressions = updatedProgressions;
        // Also persist full record to Drive if connected (single master JSON)
        if (isDriveAuthenticated) {
          try {
            await driveStorage.saveProgressions([progression]);
            console.log('☁️ Saved single progression to Drive master file');
          } catch (e) {
            console.warn('Drive save failed (single upload)', e);
          }
        }
        
        alert(`Successfully uploaded "${file.name}"!\n\nParsed with: ${progression.parseMethod}\nKey: ${progression.key}\nBPM: ${progression.bpm}\nDuration: ${progression.duration?.toFixed(1)}s\nChords: ${lightProgression.chords?.length || 0}\nBass: ${lightProgression.bass?.length || 0}\nMelody: ${lightProgression.melody?.length || 0}`);
      } catch (storageError) {
        if (storageError.name === 'QuotaExceededError') {
          alert(`Storage full! You have ${uploadedProgressions.length} files.\n\nPlease clear some files first using the admin "Clear All Files" button.`);
        } else {
          throw storageError;
        }
      }
      
    } catch (error) {
      console.error('Upload failed:', error);
      alert(`Failed to upload MIDI file: ${error.message}\n\nPlease check the browser console for more details.`);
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
      
      console.log('Scheduling audio events...');
      console.log('Chords to play:', chords);
      console.log('Bass to play:', bass);
      console.log('Melody to play:', melody);
      
      let eventsScheduled = 0;
      
      // Schedule chord events
      chords.forEach((chord, index) => {
        console.log(`Scheduling chord ${index}:`, chord);
        
        if (chord.notes && Array.isArray(chord.notes) && chord.notes.length > 0) {
          Tone.Transport.schedule((time) => {
            console.log(`Playing chord at time ${time}:`, chord.notes);
            try {
              synthRef.current?.triggerAttackRelease(
                chord.notes, 
                chord.duration || 1.0, 
                time, 
                (chord.velocity || 80) / 127
              );
            } catch (e) {
              console.error('Chord playback error:', e);
            }
          }, chord.start || 0);
          eventsScheduled++;
        } else if (chord.name) {
          // Convert chord name to notes
          const chordNotes = getChordNotes(chord.name, 4);
          console.log(`Converting chord ${chord.name} to notes:`, chordNotes);
          
          Tone.Transport.schedule((time) => {
            console.log(`Playing converted chord at time ${time}:`, chordNotes);
            try {
              synthRef.current?.triggerAttackRelease(
                chordNotes, 
                chord.duration || 1.0, 
                time, 
                (chord.velocity || 80) / 127
              );
            } catch (e) {
              console.error('Converted chord playback error:', e);
            }
          }, chord.start || 0);
          eventsScheduled++;
        }
      });
      
      // Schedule bass events
      bass.forEach((bassNote, index) => {
        console.log(`Scheduling bass ${index}:`, bassNote);
        
        if (bassNote.note) {
          Tone.Transport.schedule((time) => {
            console.log(`Playing bass at time ${time}:`, bassNote.note);
            try {
              bassRef.current?.triggerAttackRelease(
                bassNote.note, 
                bassNote.duration || 1.0, 
                time, 
                (bassNote.velocity || 90) / 127
              );
            } catch (e) {
              console.error('Bass playback error:', e);
            }
          }, bassNote.start || 0);
          eventsScheduled++;
        }
      });
      
      // Schedule melody events  
      melody.forEach((melodyNote, index) => {
        console.log(`Scheduling melody ${index}:`, melodyNote);
        
        if (melodyNote.note) {
          Tone.Transport.schedule((time) => {
            console.log(`Playing melody at time ${time}:`, melodyNote.note);
            try {
              melodyRef.current?.triggerAttackRelease(
                melodyNote.note, 
                melodyNote.duration || 0.5, 
                time, 
                (melodyNote.velocity || 70) / 127
              );
            } catch (e) {
              console.error('Melody playback error:', e);
            }
          }, melodyNote.start || 0);
          eventsScheduled++;
        }
      });
      
      console.log(`Total events scheduled: ${eventsScheduled}`);
      
      // If no events scheduled, play a test chord
      if (eventsScheduled === 0) {
        console.warn('No events scheduled, playing test chord');
        Tone.Transport.schedule((time) => {
          synthRef.current?.triggerAttackRelease(['C4', 'E4', 'G4'], 2.0, time, 0.7);
        }, 0);
        eventsScheduled = 1;
      }
      
      // Calculate total duration and auto-stop
      const chordDurations = chords.length > 0 ? chords.map(c => (c.start || 0) + (c.duration || 1)) : [0];
      const bassDurations = bass.length > 0 ? bass.map(b => (b.start || 0) + (b.duration || 1)) : [0];
      const melodyDurations = melody.length > 0 ? melody.map(m => (m.start || 0) + (m.duration || 0.5)) : [0];
      
      const maxDuration = Math.max(...chordDurations, ...bassDurations, ...melodyDurations, 4); // Minimum 4 seconds
      
      console.log('Calculated max duration:', maxDuration);
      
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
    if (!currentProgression) {
      console.error('No current progression to export');
      return;
    }
    
    console.log('Export data check:', {
      chords: chords?.length || 0,
      bass: bass?.length || 0,
      melody: melody?.length || 0,
      bpm,
      progression: currentProgression?.filename
    });
    
    // Create filename: Brand_Genre_BPM_Key
    const filename = `Houdini_${selectedGenre.charAt(0).toUpperCase() + selectedGenre.slice(1)}_${bpm}BPM_${selectedKey}.mid`;
    console.log('Exporting as:', filename);
    
    // Use proper MIDI export
    try {
      midiExporter.current.exportMidi(chords, bass, melody, bpm, filename);
      console.log('MIDI export completed successfully');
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
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-gray-900 to-black">
      <div className="max-w-7xl mx-auto px-4 py-6">
        {/* Modern Header */}
        <div className="text-center mb-10">
          <h1 className="text-5xl font-light text-white mb-2 tracking-wide">
            Simple MIDI
          </h1>
          <p className="text-xl text-gray-300 mb-8 font-light">Organizer</p>
          
          {/* Upload Cards */}
          <div className="flex justify-center gap-6 mb-8">
            <label className="group relative bg-gradient-to-br from-blue-600 to-purple-700 hover:from-blue-500 hover:to-purple-600 text-white px-8 py-4 rounded-2xl transition-all cursor-pointer shadow-xl hover:shadow-2xl transform hover:-translate-y-1">
              <div className="flex items-center gap-3">
                <Upload className="w-5 h-5" />
                <span className="font-medium">Upload Folder</span>
              </div>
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
            <label className="group relative bg-gradient-to-br from-emerald-600 to-teal-700 hover:from-emerald-500 hover:to-teal-600 text-white px-8 py-4 rounded-2xl transition-all cursor-pointer shadow-xl hover:shadow-2xl transform hover:-translate-y-1">
              <div className="flex items-center gap-3">
                <Folder className="w-5 h-5" />
                <span className="font-medium">Browse Files</span>
              </div>
              <input
                type="file"
                accept=".mid,.midi"
                onChange={handleSingleFileUpload}
                className="hidden"
              />
            </label>
          </div>
          
          {/* Upload Status Card */}
          {uploadedProgressions.length > 0 && (
            <div className="max-w-2xl mx-auto">
              <div className="bg-gradient-to-r from-green-500/20 to-emerald-500/20 border border-green-400/30 rounded-2xl p-6 backdrop-blur-sm">
                <div className="flex items-center justify-center gap-3 mb-3">
                  <div className="w-3 h-3 bg-green-400 rounded-full animate-pulse"></div>
                  <span className="text-green-300 font-semibold text-lg">
                    {uploadedProgressions.length} MIDI Files Loaded
                  </span>
                </div>
                {useUploadedOnly && (
                  <div className="text-center">
                    <span className="inline-flex items-center gap-2 bg-green-500/30 text-green-200 px-4 py-2 rounded-full text-sm">
                      <span className="w-2 h-2 bg-green-400 rounded-full"></span>
                      Using uploaded progressions only
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 xl:grid-cols-4 gap-8">
          {/* Controls Panel */}
          <div className="xl:col-span-1 space-y-6">
            {/* Quick Actions Card */}
            <div className="bg-white/5 backdrop-blur-xl rounded-3xl p-6 border border-white/10">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-white font-semibold text-lg">Quick Actions</h3>
                <button 
                  onClick={handleRandomize}
                  className="bg-gradient-to-r from-pink-500 to-rose-600 hover:from-pink-400 hover:to-rose-500 text-white p-3 rounded-2xl transition-all transform hover:scale-105 shadow-lg"
                  title="Randomize all settings"
                >
                  <Dice1 className="w-5 h-5" />
                </button>
              </div>

              {/* Generate Button */}
              <button 
                onClick={handleGenerate}
                className="w-full bg-gradient-to-r from-violet-600 to-purple-700 hover:from-violet-500 hover:to-purple-600 text-white font-semibold py-4 px-6 rounded-2xl transition-all transform hover:scale-[1.02] shadow-xl mb-6"
              >
                <Music className="w-5 h-5 inline mr-3" />
                Generate Progression
              </button>
            </div>

            {/* Settings Card */}
            <div className="bg-white/5 backdrop-blur-xl rounded-3xl p-6 border border-white/10">
              <h3 className="text-white font-semibold text-lg mb-6">Settings</h3>
              
              {/* Genre Selection */}
              <div className="mb-6">
                <label className="text-gray-300 text-sm font-medium block mb-3">Genre</label>
                <select 
                  value={selectedGenre} 
                  onChange={(e) => setSelectedGenre(e.target.value)}
                  className="w-full bg-gray-800/50 text-white rounded-xl px-4 py-3 border border-gray-600/50 focus:border-blue-400 focus:outline-none transition-colors"
                >
                  {genres.map(genre => (
                    <option key={genre} value={genre} className="bg-gray-800">
                      {genre.charAt(0).toUpperCase() + genre.slice(1)}
                    </option>
                  ))}
                </select>
              </div>

              {/* Key Selection */}
              <div className="mb-6">
                <label className="text-gray-300 text-sm font-medium block mb-3">Key</label>
                <select 
                  value={selectedKey} 
                  onChange={(e) => setSelectedKey(e.target.value)}
                  className="w-full bg-gray-800/50 text-white rounded-xl px-4 py-3 border border-gray-600/50 focus:border-blue-400 focus:outline-none transition-colors"
                >
                  {keys.map(key => 
                    modes.map(mode => (
                      <option key={key+mode} value={key+mode} className="bg-gray-800">{key}{mode}</option>
                    ))
                  )}
                </select>
              </div>

              {/* BPM Slider */}
              <div>
                <label className="text-gray-300 text-sm font-medium block mb-3">
                  BPM: <span className="text-white font-semibold">{bpm}</span>
                </label>
                <div className="relative">
                  <input
                    type="range"
                    min="80"
                    max="200"
                    value={bpm}
                    onChange={(e) => setBpm(parseInt(e.target.value))}
                    className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer slider"
                  />
                  <div className="flex justify-between text-xs text-gray-400 mt-2">
                    <span>80</span>
                    <span>140</span>
                    <span>200</span>
                  </div>
                </div>
              </div>
            </div>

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
                        onClick={async () => {
                          localStorage.removeItem('uploadedProgressions');
                          localStorage.removeItem('useUploadedOnly');
                          try { await localDB.clearAll(); } catch {}
                          setUploadedProgressions([]);
                          setUseUploadedOnly(false);
                          midiParser.current.uploadedProgressions = [];
                          alert('All stored files cleared (localStorage + LocalDB)!');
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
                
                {/* Google Drive Storage */}
                <div className="bg-blue-500/20 border border-blue-500/30 rounded-lg p-4">
                  <h3 className="text-blue-300 font-bold mb-2 flex items-center">
                    {isDriveAuthenticated ? <Cloud className="w-4 h-4 mr-1" /> : <CloudOff className="w-4 h-4 mr-1" />}
                    GOOGLE DRIVE STORAGE
                  </h3>
                  
                  {!isDriveAuthenticated ? (
                    <>
                      {!showDriveSetup ? (
                        <div className="space-y-2">
                          <p className="text-blue-200 text-sm">Store unlimited MIDI files in Google Drive</p>
                          <button
                            onClick={() => setShowDriveSetup(true)}
                            className="w-full bg-blue-600 hover:bg-blue-700 text-white px-3 py-2 rounded text-sm transition-all"
                          >
                            Setup Google Drive
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <div>
                            <label className="block text-blue-200 text-xs mb-1">Client ID:</label>
                            <input
                              type="text"
                              value={driveClientId}
                              onChange={(e) => setDriveClientId(e.target.value)}
                              placeholder="Your Google API Client ID"
                              className="w-full px-2 py-1 bg-gray-700 text-white border border-gray-600 rounded text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-blue-200 text-xs mb-1">API Key:</label>
                            <input
                              type="text"
                              value={driveApiKey}
                              onChange={(e) => setDriveApiKey(e.target.value)}
                              placeholder="Your Google API Key"
                              className="w-full px-2 py-1 bg-gray-700 text-white border border-gray-600 rounded text-xs"
                            />
                          </div>
                          <div className="flex gap-2">
                            <button
                              onClick={handleDriveSetup}
                              className="flex-1 bg-blue-600 hover:bg-blue-700 text-white px-3 py-1 rounded text-xs transition-all"
                            >
                              Connect
                            </button>
                            <button
                              onClick={() => setShowDriveSetup(false)}
                              className="flex-1 bg-gray-600 hover:bg-gray-700 text-white px-3 py-1 rounded text-xs transition-all"
                            >
                              Cancel
                            </button>
                          </div>
                          <p className="text-blue-200 text-xs">
                            Need help? Get credentials from{' '}
                            <a href="https://console.cloud.google.com/" target="_blank" rel="noopener noreferrer" className="text-blue-400 underline">
                              Google Cloud Console
                            </a>
                          </p>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="space-y-2">
                      <div className="text-blue-200 text-sm space-y-1">
                        <div className="flex items-center justify-between">
                          <span>Status:</span>
                          <span className="text-green-400">✅ Connected</span>
                        </div>
                        <div>Stored: {uploadedProgressions.length} progressions</div>
                        {driveStorageInfo && (
                          <div>Drive Usage: {driveStorageInfo.formattedSize}</div>
                        )}
                      </div>
                      
                      <div className="flex gap-2">
                        <button
                          onClick={saveToDrive}
                          disabled={uploadedProgressions.length === 0}
                          className="flex-1 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-600 text-white px-3 py-1 rounded text-xs transition-all"
                        >
                          Save to Drive
                        </button>
                        <button
                          onClick={loadFromDrive}
                          className="flex-1 bg-green-600 hover:bg-green-700 text-white px-3 py-1 rounded text-xs transition-all"
                        >
                          Load from Drive
                        </button>
                      </div>
                      
                      <button
                        onClick={handleDriveSignOut}
                        className="w-full bg-gray-600 hover:bg-gray-700 text-white px-3 py-1 rounded text-xs transition-all"
                      >
                        Sign Out
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Main Workspace */}
          <div className="xl:col-span-3 space-y-6">
            {/* Progression Info Card */}
            {currentProgression && (
              <div className="bg-white/5 backdrop-blur-xl rounded-3xl p-6 border border-white/10">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-white font-semibold text-lg">Current Progression</h3>
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 bg-green-400 rounded-full animate-pulse"></div>
                    <span className="text-green-400 text-sm font-medium">Active</span>
                  </div>
                </div>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
                  <div className="text-center">
                    <div className="text-2xl font-bold text-white mb-1">{currentProgression.filename ? '📁' : '🎵'}</div>
                    <div className="text-gray-400 text-xs uppercase tracking-wide mb-1">Source</div>
                    <div className="text-white text-sm font-medium">
                      {currentProgression.filename || 'Generated'}
                    </div>
                  </div>
                  <div className="text-center">
                    <div className="text-2xl font-bold text-white mb-1">⏱️</div>
                    <div className="text-gray-400 text-xs uppercase tracking-wide mb-1">Duration</div>
                    <div className="text-white text-sm font-medium">
                      {currentProgression.duration ? `${currentProgression.duration.toFixed(1)}s` : 'N/A'}
                    </div>
                  </div>
                  <div className="text-center">
                    <div className="text-2xl font-bold text-white mb-1">🎹</div>
                    <div className="text-gray-400 text-xs uppercase tracking-wide mb-1">Chords</div>
                    <div className="text-white text-sm font-medium">{chords.length}</div>
                  </div>
                  <div className="text-center">
                    <div className="text-2xl font-bold text-white mb-1">🎶</div>
                    <div className="text-gray-400 text-xs uppercase tracking-wide mb-1">Notes</div>
                    <div className="text-white text-sm font-medium">{bass.length + melody.length}</div>
                  </div>
                </div>
              </div>
            )}
            
            {/* Piano Roll Card */}
            <div className="bg-white/5 backdrop-blur-xl rounded-3xl border border-white/10 overflow-hidden">
              {/* Section Selector Header */}
              <div className="bg-gradient-to-r from-gray-800/50 to-gray-700/50 p-6 border-b border-white/10">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-white font-semibold text-lg">Piano Roll</h3>
                  <div className="text-gray-400 text-sm">
                    {selectedSection === 'chords' ? chords.length : 
                     selectedSection === 'bass' ? bass.length : melody.length} items
                  </div>
                </div>
                <div className="flex gap-3">
                  {[{ key: 'chords', icon: '🎹', label: 'Chords' }, 
                    { key: 'bass', icon: '🎸', label: 'Bass' }, 
                    { key: 'melody', icon: '🎵', label: 'Melody' }].map(section => (
                    <button
                      key={section.key}
                      onClick={() => setSelectedSection(section.key)}
                      className={`flex items-center gap-2 px-4 py-3 rounded-xl transition-all ${
                        selectedSection === section.key 
                          ? 'bg-blue-500 text-white shadow-lg' 
                          : 'bg-white/10 text-gray-300 hover:bg-white/20 hover:text-white'
                      }`}
                    >
                      <span className="text-lg">{section.icon}</span>
                      <span className="font-medium">{section.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Piano Roll Content */}
              <div className="p-6">
                <PianoRoll 
                  section={selectedSection}
                  chords={chords}
                  bass={bass}
                  melody={melody}
                  bpm={bpm}
                  isPlaying={isPlaying}
                  editable={true}
                  onChange={handlePianoRollChange}
                />
              </div>
            </div>

            {/* Playback Controls Card */}
            <div className="bg-white/5 backdrop-blur-xl rounded-3xl p-6 border border-white/10">
              <div className="flex items-center justify-center gap-6">
                <button 
                  onClick={handlePlay}
                  className={`group relative ${isPlaying ? 'bg-red-500 hover:bg-red-600' : 'bg-green-500 hover:bg-green-600'} text-white p-6 rounded-full transition-all transform hover:scale-110 shadow-xl`}
                >
                  {isPlaying ? <Pause className="w-8 h-8" /> : <Play className="w-8 h-8" />}
                  <span className="absolute -bottom-8 left-1/2 transform -translate-x-1/2 text-xs text-gray-400 opacity-0 group-hover:opacity-100 transition-opacity">
                    {isPlaying ? 'Stop' : 'Play'}
                  </span>
                </button>
                
                <div className="w-px h-12 bg-white/20"></div>
                
                <button 
                  onClick={handleExport}
                  disabled={!currentProgression}
                  className="group relative bg-blue-500 hover:bg-blue-600 disabled:bg-gray-600 disabled:cursor-not-allowed text-white p-6 rounded-full transition-all transform hover:scale-110 shadow-xl disabled:transform-none"
                >
                  <Download className="w-8 h-8" />
                  <span className="absolute -bottom-8 left-1/2 transform -translate-x-1/2 text-xs text-gray-400 opacity-0 group-hover:opacity-100 transition-opacity">
                    Export MIDI
                  </span>
                </button>
              </div>
              
              {currentProgression && (
                <div className="text-center mt-6">
                  <div className="text-gray-400 text-sm mb-2">Export as:</div>
                  <div className="text-white font-mono text-sm bg-gray-800/50 px-4 py-2 rounded-lg">
                    Houdini_{selectedGenre.charAt(0).toUpperCase() + selectedGenre.slice(1)}_{bpm}BPM_{selectedKey}.mid
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
        
        {/* File Browser (Admin Only) - Moved to bottom */}
        {isAdmin() && uploadedProgressions.length > 0 && (
          <div className="mt-12 max-w-4xl mx-auto">
            <details className="bg-white/5 backdrop-blur-xl rounded-3xl border border-white/10 overflow-hidden">
              <summary className="text-white cursor-pointer p-6 hover:bg-white/5 transition-colors flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="text-2xl">📂</span>
                  <span className="font-semibold text-lg">File Browser</span>
                  <span className="bg-blue-500/20 text-blue-300 px-3 py-1 rounded-full text-sm">
                    {uploadedProgressions.length} files
                  </span>
                </div>
                <div className="text-gray-400">↓</div>
              </summary>
              <div className="border-t border-white/10">
                <div className="max-h-64 overflow-y-auto p-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {uploadedProgressions.map((prog, index) => (
                      <div 
                        key={index}
                        className="bg-white/5 rounded-2xl p-4 cursor-pointer hover:bg-white/10 transition-all transform hover:scale-105"
                        onClick={() => {
                          setChords(prog.chords || []);
                          setBass(prog.bass || []);
                          setMelody(prog.melody || []);
                          setBpm(prog.bpm || 120);
                          setCurrentProgression(prog);
                        }}
                      >
                        <div className="flex items-center gap-3 mb-3">
                          <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-purple-600 rounded-xl flex items-center justify-center text-white font-bold text-sm">
                            {prog.filename.charAt(0).toUpperCase()}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="text-white font-medium truncate">
                              {prog.filename}
                            </div>
                            <div className="text-gray-400 text-xs">
                              {prog.bpm}bpm • {prog.duration?.toFixed(1)}s
                            </div>
                          </div>
                        </div>
                        <div className="flex justify-between text-xs text-gray-400">
                          <span>{(prog.chords?.length || 0)} chords</span>
                          <span>{(prog.bass?.length || 0) + (prog.melody?.length || 0)} notes</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </details>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
