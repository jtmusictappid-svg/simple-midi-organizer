class GoogleDriveStorage {
  constructor() {
    this.isInitialized = false;
    this.accessToken = null;
    this.folderId = null;
    this.CLIENT_ID = null; // Will be set by user
    this.API_KEY = null;   // Will be set by user
  }

  // Initialize Google Drive API with new Google Identity Services
  async initialize(clientId, apiKey) {
    try {
      console.log('🔄 Initializing Google Drive...', { clientId: clientId.substring(0, 10) + '...', apiKey: apiKey.substring(0, 10) + '...' });
      
      this.CLIENT_ID = clientId;
      this.API_KEY = apiKey;

      // Load Google API and Google Identity Services scripts
      if (!window.gapi) {
        console.log('📦 Loading Google API script...');
        await this.loadGoogleAPI();
        console.log('✅ Google API script loaded');
      }

      if (!window.google) {
        console.log('📦 Loading Google Identity Services...');
        await this.loadGoogleIdentity();
        console.log('✅ Google Identity Services loaded');
      }

      // Initialize gapi client
      console.log('🔧 Loading gapi client...');
      await new Promise((resolve, reject) => {
        window.gapi.load('client', {
          callback: resolve,
          onerror: reject
        });
      });
      console.log('✅ Gapi client loaded');

      console.log('🔐 Initializing client...');
      await window.gapi.client.init({
        apiKey: this.API_KEY,
        discoveryDocs: ['https://www.googleapis.com/discovery/v1/apis/drive/v3/rest']
      });

      this.isInitialized = true;
      console.log('✅ Google Drive API initialized successfully');
      return true;
    } catch (error) {
      console.error('❌ Failed to initialize Google Drive:', error);
      alert(`Initialization failed: ${error.message || error}`);
      return false;
    }
  }

  async loadGoogleAPI() {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://apis.google.com/js/api.js';
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }

  async loadGoogleIdentity() {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }

  // Authenticate user with new Google Identity Services
  async authenticate() {
    if (!this.isInitialized) {
      throw new Error('Google Drive not initialized');
    }

    return new Promise((resolve, reject) => {
      try {
        console.log('🔐 Starting authentication with Google Identity Services...');
        
        const tokenClient = window.google.accounts.oauth2.initTokenClient({
          client_id: this.CLIENT_ID,
          scope: 'https://www.googleapis.com/auth/drive.file',
          callback: async (response) => {
            if (response.error) {
              console.error('❌ Token request failed:', response.error);
              reject(new Error(response.error));
              return;
            }

            console.log('🔑 Access token received');
            this.accessToken = response.access_token;
            
            // Set the token for gapi client
            window.gapi.client.setToken({ access_token: this.accessToken });
            
            try {
              // Create or find MIDI storage folder
              console.log('📁 Setting up storage folder...');
              await this.ensureStorageFolder();
              
              console.log('✅ Google Drive authenticated successfully');
              resolve(true);
            } catch (error) {
              console.error('❌ Folder setup failed:', error);
              reject(error);
            }
          }
        });

        console.log('🚪 Requesting access token...');
        tokenClient.requestAccessToken();
        
      } catch (error) {
        console.error('❌ Authentication setup failed:', error);
        reject(error);
      }
    });
  }

  // Create MIDI storage folder if it doesn't exist
  async ensureStorageFolder() {
    const folderName = 'HOUDINI_MIDI_Storage';
    
    try {
      // Search for existing folder
      const response = await window.gapi.client.drive.files.list({
        q: `name='${folderName}' and mimeType='application/vnd.google-apps.folder'`,
        fields: 'files(id, name)'
      });

      if (response.result.files.length > 0) {
        this.folderId = response.result.files[0].id;
        console.log('Found existing MIDI storage folder:', this.folderId);
      } else {
        // Create new folder
        const folderResponse = await window.gapi.client.drive.files.create({
          resource: {
            name: folderName,
            mimeType: 'application/vnd.google-apps.folder'
          }
        });
        
        this.folderId = folderResponse.result.id;
        console.log('Created new MIDI storage folder:', this.folderId);
      }
    } catch (error) {
      console.error('Failed to create/find storage folder:', error);
      throw error;
    }
  }

  // Save MIDI progressions data to Google Drive
  async saveProgressions(progressions) {
    if (!this.folderId || !this.accessToken) {
      throw new Error('Google Drive not properly authenticated');
    }

    try {
      // Always upsert into a single rolling file to avoid many tiny files.
      const masterName = 'midi_progressions.json';

      // Find existing master file
      const list = await window.gapi.client.drive.files.list({
        q: `'${this.folderId}' in parents and name='${masterName}'`,
        fields: 'files(id, name)'
      });

      let existing = [];
      if (list.result.files && list.result.files.length > 0) {
        const masterId = list.result.files[0].id;
        // Load existing data for merge
        const getResp = await fetch(`https://www.googleapis.com/drive/v3/files/${masterId}?alt=media`, {
          headers: { 'Authorization': `Bearer ${this.accessToken}` }
        });
        if (getResp.ok) {
          try {
            existing = await getResp.json();
          } catch {
            existing = [];
          }
        }

        // Merge and dedupe by filename (prefer richer entry with more chords)
        const mergedMap = new Map();
        const ingest = (arr) => {
          (arr || []).forEach(p => {
            const key = p?.filename || `${p?.bpm || ''}-${p?.key || ''}-${mergedMap.size}`;
            if (!mergedMap.has(key)) {
              mergedMap.set(key, p);
            } else {
              const cur = mergedMap.get(key);
              const curScore = (cur?.chords?.length || 0) + (cur?.bass?.length || 0) + (cur?.melody?.length || 0);
              const newScore = (p?.chords?.length || 0) + (p?.bass?.length || 0) + (p?.melody?.length || 0);
              if (newScore > curScore) mergedMap.set(key, p);
            }
          });
        };
        ingest(existing);
        ingest(progressions);

        const merged = Array.from(mergedMap.values());
        const blob = new Blob([JSON.stringify(merged, null, 2)], { type: 'application/json' });

        // Update the existing master file via multipart PATCH
        const form = new FormData();
        form.append('metadata', new Blob([JSON.stringify({ name: masterName })], { type: 'application/json' }));
        form.append('file', blob);

        const updateResp = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${masterId}?uploadType=multipart`, {
          method: 'PATCH',
          headers: { 'Authorization': `Bearer ${this.accessToken}` },
          body: form
        });
        if (!updateResp.ok) throw new Error(`Update failed: ${updateResp.statusText}`);
        const result = await updateResp.json();
        console.log('Progressions updated in Google Drive:', result.id, `(${merged.length} items)`);
        return result;
      } else {
        // Create new master file
        const blob = new Blob([JSON.stringify(progressions, null, 2)], { type: 'application/json' });
        const metadata = { name: masterName, parents: [this.folderId] };
        const form = new FormData();
        form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
        form.append('file', blob);

        const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${this.accessToken}` },
          body: form
        });
        if (!response.ok) throw new Error(`Upload failed: ${response.statusText}`);
        const result = await response.json();
        console.log('Progressions saved to Google Drive:', result.id, `(${progressions.length} items)`);
        return result;
      }
    } catch (error) {
      console.error('Failed to save to Google Drive:', error);
      throw error;
    }
  }

  // Load MIDI progressions from Google Drive
  // Merges all saved batches to avoid only showing the most-recent file
  async loadProgressions() {
    if (!this.folderId || !this.accessToken) {
      throw new Error('Google Drive not properly authenticated');
    }

    try {
      // Prefer the single rolling master file if present
      const masterList = await window.gapi.client.drive.files.list({
        q: `'${this.folderId}' in parents and name='midi_progressions.json'`,
        fields: 'files(id, name, createdTime)'
      });

      if (masterList.result.files && masterList.result.files.length > 0) {
        const master = masterList.result.files[0];
        const resp = await fetch(`https://www.googleapis.com/drive/v3/files/${master.id}?alt=media`, {
          headers: { 'Authorization': `Bearer ${this.accessToken}` }
        });
        if (!resp.ok) throw new Error(`Download failed: ${resp.statusText}`);
        const data = await resp.json();
        console.log(`Loaded ${Array.isArray(data) ? data.length : 0} progressions from master file`);
        return Array.isArray(data) ? data : [];
      }

      // Fallback: find all saved progressions files, newest first
      const response = await window.gapi.client.drive.files.list({
        q: `'${this.folderId}' in parents and name contains 'midi_progressions'`,
        orderBy: 'createdTime desc',
        fields: 'files(id, name, createdTime)'
      });

      const files = response.result.files || [];
      if (files.length === 0) {
        console.log('No saved progressions found');
        return [];
      }

      // Merge contents from all files, newest first, dedupe by filename
      const merged = new Map();
      for (const f of files) {
        try {
          const fileResponse = await fetch(`https://www.googleapis.com/drive/v3/files/${f.id}?alt=media`, {
            headers: { 'Authorization': `Bearer ${this.accessToken}` }
          });
          if (!fileResponse.ok) {
            console.warn('Skip failed file download:', f.name, fileResponse.statusText);
            continue;
          }
          const items = await fileResponse.json();
          if (Array.isArray(items)) {
            for (const prog of items) {
              const key = prog?.filename || `${prog?.bpm || ''}-${prog?.key || ''}-${merged.size}`;
              if (!merged.has(key)) {
                merged.set(key, prog);
              } else {
                // Prefer richer entries (more chords/notes) over trimmed ones
                const existing = merged.get(key);
                const newChordCount = Array.isArray(prog?.chords) ? prog.chords.length : 0;
                const oldChordCount = Array.isArray(existing?.chords) ? existing.chords.length : 0;
                const newNoteSum = (prog?.bass?.length || 0) + (prog?.melody?.length || 0);
                const oldNoteSum = (existing?.bass?.length || 0) + (existing?.melody?.length || 0);
                if (newChordCount > oldChordCount || newNoteSum > oldNoteSum) {
                  merged.set(key, prog);
                }
              }
            }
          }
        } catch (e) {
          console.warn('Failed to merge file:', f.name, e);
        }
      }

      const result = Array.from(merged.values());
      console.log(`Loaded and merged ${result.length} progressions from ${files.length} file(s)`);
      return result;
    } catch (error) {
      console.error('Failed to load from Google Drive:', error);
      throw error;
    }
  }

  // Check if user is authenticated
  isAuthenticated() {
    return this.isInitialized && this.accessToken && this.folderId;
  }

  // Sign out
  async signOut() {
    if (this.isInitialized && this.accessToken) {
      // Revoke the access token
      if (window.google && window.google.accounts.oauth2) {
        window.google.accounts.oauth2.revoke(this.accessToken, () => {
          console.log('Token revoked');
        });
      }
      
      // Clear gapi client token
      if (window.gapi && window.gapi.client) {
        window.gapi.client.setToken(null);
      }
      
      this.accessToken = null;
      this.folderId = null;
      console.log('Signed out from Google Drive');
    }
  }

  // Get storage info
  async getStorageInfo() {
    if (!this.isAuthenticated()) {
      return { error: 'Not authenticated' };
    }

    try {
      const response = await window.gapi.client.drive.files.list({
        q: `'${this.folderId}' in parents`,
        fields: 'files(id, name, size, createdTime)'
      });

      const files = response.result.files || [];
      const totalSize = files.reduce((sum, file) => sum + parseInt(file.size || 0), 0);
      
      return {
        fileCount: files.length,
        totalSize: totalSize,
        formattedSize: this.formatBytes(totalSize),
        files: files
      };
    } catch (error) {
      console.error('Failed to get storage info:', error);
      return { error: error.message };
    }
  }

  formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }
}

export default GoogleDriveStorage;
