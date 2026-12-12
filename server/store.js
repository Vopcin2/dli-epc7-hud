import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const MAX_EVENTS = 500;

function createDefaultConfig() {
  return {
    outlets: {
      '1': {
        id: 1,
        name: 'CORE ROUTER',
        icon: 'router',
        tag: 'NET',
        wattage: '35W',
        notes: 'Primary gateway and WAN uplink',
        locked: true
      },
      '2': {
        id: 2,
        name: 'NAS ARRAY',
        icon: 'hard-drive',
        tag: 'STORAGE',
        wattage: '140W',
        notes: 'Primary RAID storage array',
        locked: true
      },
      '3': {
        id: 3,
        name: 'PROXMOX NODE 1',
        icon: 'server',
        tag: 'COMPUTE',
        wattage: '220W',
        notes: 'Main hypervisor node',
        locked: false
      },
      '4': {
        id: 4,
        name: 'POE SWITCH',
        icon: 'network',
        tag: 'NET',
        wattage: '65W',
        notes: 'Core PoE+ distribution switch',
        locked: false
      },
      '5': {
        id: 5,
        name: 'GPU WORKSTATION',
        icon: 'cpu',
        tag: 'LAB',
        wattage: '450W',
        notes: 'Local inference and compute rig',
        locked: false
      },
      '6': {
        id: 6,
        name: 'KVM / CONSOLE',
        icon: 'monitor',
        tag: 'CONSOLE',
        wattage: '45W',
        notes: 'Rack display and IP-KVM unit',
        locked: false
      },
      '7': {
        id: 7,
        name: 'TEST BENCH',
        icon: 'zap',
        tag: 'LAB',
        wattage: '80W',
        notes: 'Auxiliary hardware test rail',
        locked: false
      },
      '8': {
        id: 8,
        name: 'AUX FAN BANK',
        icon: 'fan',
        tag: 'COOLING',
        wattage: '25W',
        notes: 'Rack exhaust cooling fans',
        locked: false
      }
    },
    sequences: [
      {
        id: 'seq-cold-boot',
        name: 'COLD BOOT STACK',
        description: 'Staggered startup for network, storage, and compute nodes',
        steps: [
          { outlet: 1, action: 'ON', delaySeconds: 1 },
          { outlet: 4, action: 'ON', delaySeconds: 1 },
          { outlet: 2, action: 'ON', delaySeconds: 2 },
          { outlet: 3, action: 'ON', delaySeconds: 0 }
        ]
      },
      {
        id: 'seq-lab-reset',
        name: 'LAB RAIL CYCLE',
        description: 'Cycle workstation and test bench outlets',
        steps: [
          { outlet: 5, action: 'CYCLE', delaySeconds: 2 },
          { outlet: 7, action: 'CYCLE', delaySeconds: 0 }
        ]
      }
    ],
    scripts: [
      {
        id: 'scr-watchdog',
        label: 'WATCHDOG RECOVERY',
        scriptRef: '100',
        description: 'Run controller auto-ping watchdog recovery line'
      },
      {
        id: 'scr-stagger',
        label: 'STAGGERED REBOOT',
        scriptRef: 'staggered_reboot',
        description: 'Execute controller-side staggered reboot script'
      }
    ]
  };
}

export class LocalStore {
  constructor(dataDir = path.resolve(process.cwd(), 'data')) {
    this.dataDir = dataDir;
    this.configPath = path.join(this.dataDir, 'config.json');
    this.eventsPath = path.join(this.dataDir, 'events.json');
    fs.mkdirSync(this.dataDir, { recursive: true });
    this.config = this._loadJson(this.configPath, createDefaultConfig());
    this.events = this._loadJson(this.eventsPath, []);
    this._ensureOutletDefaults();
  }

  _loadJson(filePath, fallback) {
    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf8');
        return JSON.parse(raw);
      }
    } catch {
      // Fall back to default state if file is unreadable or corrupt
    }
    this._saveJson(filePath, fallback);
    return fallback;
  }

  _saveJson(filePath, data) {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpPath, filePath);
  }

  _ensureOutletDefaults() {
    const defaults = createDefaultConfig();
    if (!this.config.outlets) this.config.outlets = {};
    for (let i = 1; i <= 8; i += 1) {
      const key = String(i);
      if (!this.config.outlets[key]) {
        this.config.outlets[key] = defaults.outlets[key];
      }
    }
    if (!Array.isArray(this.config.sequences)) {
      this.config.sequences = defaults.sequences;
    }
    if (!Array.isArray(this.config.scripts)) {
      this.config.scripts = defaults.scripts;
    }
  }

  getConfig() {
    return structuredClone(this.config);
  }

  getOutletMeta(id) {
    const key = String(id);
    return this.config.outlets[key] ? { ...this.config.outlets[key] } : null;
  }

  updateOutletMeta(id, patch) {
    const key = String(id);
    const existing = this.config.outlets[key];
    if (!existing) return null;

    const updated = {
      ...existing,
      name: patch.name !== undefined ? String(patch.name).trim().slice(0, 40) : existing.name,
      icon: patch.icon !== undefined ? String(patch.icon).trim().slice(0, 30) : existing.icon,
      tag: patch.tag !== undefined ? String(patch.tag).trim().slice(0, 20) : existing.tag,
      wattage: patch.wattage !== undefined ? String(patch.wattage).trim().slice(0, 20) : existing.wattage,
      notes: patch.notes !== undefined ? String(patch.notes).trim().slice(0, 200) : existing.notes,
      locked: patch.locked !== undefined ? Boolean(patch.locked) : existing.locked
    };
    this.config.outlets[key] = updated;
    this._saveJson(this.configPath, this.config);
    return { ...updated };
  }

  getSequences() {
    return structuredClone(this.config.sequences);
  }

  saveSequence(seq) {
    const id = seq.id || `seq-${crypto.randomBytes(4).toString('hex')}`;
    const cleaned = {
      id,
      name: String(seq.name || 'UNTITLED SEQUENCE').trim().slice(0, 60),
      description: String(seq.description || '').trim().slice(0, 200),
      steps: Array.isArray(seq.steps)
        ? seq.steps.map((step) => ({
            outlet: Math.min(8, Math.max(1, Number(step.outlet) || 1)),
            action: ['ON', 'OFF', 'CYCLE'].includes(String(step.action).toUpperCase())
              ? String(step.action).toUpperCase()
              : 'ON',
            delaySeconds: Math.max(0, Math.min(300, Number(step.delaySeconds) || 0))
          }))
        : []
    };

    const idx = this.config.sequences.findIndex((item) => item.id === id);
    if (idx >= 0) {
      this.config.sequences[idx] = cleaned;
    } else {
      this.config.sequences.push(cleaned);
    }
    this._saveJson(this.configPath, this.config);
    return structuredClone(cleaned);
  }

  deleteSequence(id) {
    const before = this.config.sequences.length;
    this.config.sequences = this.config.sequences.filter((item) => item.id !== id);
    if (this.config.sequences.length !== before) {
      this._saveJson(this.configPath, this.config);
      return true;
    }
    return false;
  }

  getScripts() {
    return structuredClone(this.config.scripts);
  }

  saveScript(script) {
    const id = script.id || `scr-${crypto.randomBytes(4).toString('hex')}`;
    const cleaned = {
      id,
      label: String(script.label || 'CUSTOM SCRIPT').trim().slice(0, 60),
      scriptRef: String(script.scriptRef || '').trim().slice(0, 60),
      description: String(script.description || '').trim().slice(0, 200)
    };
    const idx = this.config.scripts.findIndex((item) => item.id === id);
    if (idx >= 0) {
      this.config.scripts[idx] = cleaned;
    } else {
      this.config.scripts.push(cleaned);
    }
    this._saveJson(this.configPath, this.config);
    return structuredClone(cleaned);
  }

  deleteScript(id) {
    const before = this.config.scripts.length;
    this.config.scripts = this.config.scripts.filter((item) => item.id !== id);
    if (this.config.scripts.length !== before) {
      this._saveJson(this.configPath, this.config);
      return true;
    }
    return false;
  }

  addEvent({ category = 'system', level = 'info', message, details = null }) {
    const entry = {
      id: `evt-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      timestamp: new Date().toISOString(),
      category,
      level,
      message: String(message),
      details
    };
    this.events.unshift(entry);
    if (this.events.length > MAX_EVENTS) {
      this.events = this.events.slice(0, MAX_EVENTS);
    }
    this._saveJson(this.eventsPath, this.events);
    return entry;
  }

  getEvents(category) {
    if (!category || category === 'all') {
      return structuredClone(this.events);
    }
    return structuredClone(this.events.filter((evt) => evt.category === category));
  }

  clearEvents() {
    this.events = [];
    this._saveJson(this.eventsPath, this.events);
  }
}
