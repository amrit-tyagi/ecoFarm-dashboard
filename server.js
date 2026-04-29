const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

// ============ SIMULATION ENGINE ============
class EcoFarmSimulator {
  constructor() {
    this.simTime = new Date(2026, 3, 29, 6, 0, 0); // Start at 6 AM
    this.tickCount = 0;
    this.nodes = [
      this.createNode(1, 'Node North', 'N', 42),
      this.createNode(2, 'Node South', 'S', 38),
      this.createNode(3, 'Node East', 'E', 45),
      this.createNode(4, 'Node West', 'W', 40)
    ];
    this.pump = { status: 'off', cycles: 0, lastChange: null };
    this.waterConsumed = 0;
    this.baselineWater = 0;
    this.moistureHistory = [];
    this.predictionHistory = [];
    this.temperatureHistory = [];
    this.alerts = [];
    this.diseaseScans = [];
    this.lastScanTick = -999;
    this.THETA_LOW = 30;
    this.THETA_HIGH = 50;
  }

  createNode(id, name, pos, moisture) {
    return {
      id, name, position: pos,
      sensors: { soilMoisture: moisture, temperature: 28, humidity: 60, light: 40000, pH: 6.5 },
      battery: { voltage: 3.9, soc: 85, solarVoltage: 4.2 },
      status: 'active', uptime: 98.5 + Math.random() * 1.5,
      dutyCycle: 'normal'
    };
  }

  getSimHour() {
    return this.simTime.getHours() + this.simTime.getMinutes() / 60;
  }

  noise(amp) { return (Math.random() - 0.5) * 2 * amp; }

  tick() {
    // Advance sim time by 5 minutes per tick
    this.simTime = new Date(this.simTime.getTime() + 5 * 60 * 1000);
    this.tickCount++;
    const h = this.getSimHour();

    // Update each node
    for (const node of this.nodes) {
      this.updateSensors(node, h);
      this.updateBattery(node, h);
      this.updateDutyCycle(node);
    }

    // Run ML irrigation logic
    this.runIrrigationML();

    // Record history
    const avgMoisture = this.avgMoisture();
    const prediction = this.predictMoisture(avgMoisture, h);
    const timeLabel = this.simTime.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });

    this.moistureHistory.push({ time: timeLabel, value: avgMoisture });
    this.predictionHistory.push({ time: timeLabel, value: prediction });
    this.temperatureHistory.push({ time: timeLabel, value: this.nodes[0].sensors.temperature });

    // Keep last 100 points
    if (this.moistureHistory.length > 100) {
      this.moistureHistory.shift();
      this.predictionHistory.shift();
      this.temperatureHistory.shift();
    }

    // Disease scan every ~60 ticks (simulated weekly UAV flight = every 5 hours sim time)
    if (this.tickCount - this.lastScanTick > 60) {
      this.runDiseaseScan();
      this.lastScanTick = this.tickCount;
    }
  }

  updateSensors(node, h) {
    // Temperature: daily cycle
    const baseTemp = 28 + 10 * Math.sin((h - 8) * Math.PI / 12);
    node.sensors.temperature = Math.max(18, Math.min(42, baseTemp + this.noise(1.5)));

    // Humidity: inverse of temperature
    node.sensors.humidity = Math.max(30, Math.min(90, 75 - 30 * Math.sin((h - 8) * Math.PI / 12) + this.noise(3)));

    // Light: bell curve during day
    const lightBase = h >= 6 && h <= 18 ? 80000 * Math.sin((h - 6) * Math.PI / 12) : 0;
    node.sensors.light = Math.max(0, lightBase + this.noise(3000));

    // pH: stable with slight variation
    node.sensors.pH = 6.5 + this.noise(0.2);

    // Soil moisture: decreases naturally, increases when pump is on
    const evapRate = 0.15 * (node.sensors.temperature / 30) * (1 + node.sensors.light / 80000);
    if (this.pump.status === 'on') {
      node.sensors.soilMoisture += 0.8 + this.noise(0.1);
    } else {
      node.sensors.soilMoisture -= evapRate + this.noise(0.05);
    }
    node.sensors.soilMoisture = Math.max(15, Math.min(65, node.sensors.soilMoisture));
  }

  updateBattery(node, h) {
    const solarInput = h >= 6 && h <= 18 ? 5.0 * Math.sin((h - 6) * Math.PI / 12) : 0;
    node.battery.solarVoltage = Math.max(0, solarInput + this.noise(0.1));

    if (solarInput > 1) {
      node.battery.soc = Math.min(100, node.battery.soc + 0.3);
    } else {
      node.battery.soc = Math.max(20, node.battery.soc - 0.1);
    }
    node.battery.voltage = 3.0 + (node.battery.soc / 100) * 1.2;

    // Adaptive duty cycle
    if (node.battery.voltage < 3.2) {
      node.status = 'sleeping';
      node.dutyCycle = 'deep_sleep';
    } else if (node.battery.solarVoltage > 4.0) {
      node.status = 'active';
      node.dutyCycle = 'high_frequency';
    } else {
      node.status = 'active';
      node.dutyCycle = 'normal';
    }
  }

  updateDutyCycle(node) {
    if (node.status === 'active') {
      node.uptime = Math.min(100, node.uptime + 0.001);
    }
  }

  avgMoisture() {
    return this.nodes.reduce((s, n) => s + n.sensors.soilMoisture, 0) / this.nodes.length;
  }

  predictMoisture(current, h) {
    // Simulate XGBoost prediction: moisture 60 min ahead
    const tempEffect = (this.nodes[0].sensors.temperature - 25) * 0.08;
    const lightEffect = (this.nodes[0].sensors.light / 80000) * 0.5;
    const pumpEffect = this.pump.status === 'on' ? 3.5 : 0;
    const prediction = current - tempEffect - lightEffect + pumpEffect + this.noise(0.8);
    return Math.max(10, Math.min(65, prediction));
  }

  runIrrigationML() {
    const avg = this.avgMoisture();
    const predicted = this.predictMoisture(avg, this.getSimHour());

    if (predicted < this.THETA_LOW && this.pump.status === 'off') {
      this.pump.status = 'on';
      this.pump.cycles++;
      this.pump.lastChange = this.simTime.toISOString();
      this.addAlert('info', `Pump activated — predicted moisture ${predicted.toFixed(1)}% < ${this.THETA_LOW}%`);
    } else if (predicted >= this.THETA_HIGH && this.pump.status === 'on') {
      this.pump.status = 'off';
      this.pump.lastChange = this.simTime.toISOString();
      this.addAlert('success', `Pump deactivated — predicted moisture ${predicted.toFixed(1)}% ≥ ${this.THETA_HIGH}%`);
    }

    if (this.pump.status === 'on') {
      this.waterConsumed += 0.5;
      this.baselineWater += 0.65; // static threshold would use more
    } else {
      this.baselineWater += 0.05;
    }
  }

  runDiseaseScan() {
    const zones = ['NW', 'NE', 'SW', 'SE'];
    const scan = {
      id: this.diseaseScans.length + 1,
      time: this.simTime.toISOString(),
      timeLabel: this.simTime.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
      zones: zones.map(z => {
        const isDiseased = z === 'SE' ? Math.random() < 0.6 : Math.random() < 0.1;
        return {
          zone: z,
          status: isDiseased ? 'diseased' : 'healthy',
          confidence: isDiseased ? 0.85 + Math.random() * 0.12 : 0.90 + Math.random() * 0.09,
          sensorFusion: {
            imageScore: Math.random() * 0.5 + 0.5,
            sensorScore: Math.random() * 0.3 + 0.6
          }
        };
      }),
      overallAccuracy: 0.91 + Math.random() * 0.04
    };
    this.diseaseScans.unshift(scan);
    if (this.diseaseScans.length > 20) this.diseaseScans.pop();

    const diseased = scan.zones.filter(z => z.status === 'diseased');
    if (diseased.length > 0) {
      this.addAlert('warning', `Disease detected in zone(s): ${diseased.map(d => d.zone).join(', ')}`);
    } else {
      this.addAlert('success', 'UAV scan complete — all zones healthy');
    }
  }

  addAlert(type, message) {
    this.alerts.unshift({
      id: Date.now(),
      type,
      message,
      time: this.simTime.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
      simTime: this.simTime.toISOString()
    });
    if (this.alerts.length > 50) this.alerts.pop();
  }

  getState() {
    const waterSaved = this.baselineWater > 0
      ? ((1 - this.waterConsumed / this.baselineWater) * 100).toFixed(1)
      : 22;
    return {
      simTime: this.simTime.toISOString(),
      simTimeFormatted: this.simTime.toLocaleString('en-US', {
        weekday: 'short', month: 'short', day: 'numeric',
        hour: '2-digit', minute: '2-digit', hour12: false
      }),
      nodes: this.nodes,
      pump: this.pump,
      irrigation: {
        avgMoisture: this.avgMoisture(),
        predictedMoisture: this.predictMoisture(this.avgMoisture(), this.getSimHour()),
        thetaLow: this.THETA_LOW,
        thetaHigh: this.THETA_HIGH,
        waterConsumed: this.waterConsumed.toFixed(1),
        waterSaved: waterSaved,
        pumpCycles: this.pump.cycles
      },
      moistureHistory: this.moistureHistory,
      predictionHistory: this.predictionHistory,
      temperatureHistory: this.temperatureHistory,
      diseaseScans: this.diseaseScans.slice(0, 5),
      alerts: this.alerts.slice(0, 15),
      systemStats: {
        avgUptime: (this.nodes.reduce((s, n) => s + n.uptime, 0) / this.nodes.length).toFixed(1),
        avgPower: (87 + this.noise(5)).toFixed(0),
        peakPower: 140
      }
    };
  }
}

const sim = new EcoFarmSimulator();

// REST API
app.get('/api/state', (req, res) => res.json(sim.getState()));
app.post('/api/pump', (req, res) => {
  const { action } = req.body;
  if (action === 'on' || action === 'off') {
    sim.pump.status = action;
    sim.addAlert('info', `Manual pump override: ${action.toUpperCase()}`);
  }
  res.json({ status: sim.pump.status });
});

// WebSocket
io.on('connection', (socket) => {
  console.log('Dashboard connected');
  socket.emit('state', sim.getState());
  socket.on('disconnect', () => console.log('Dashboard disconnected'));
});

// Simulation loop: tick every 2 seconds
setInterval(() => {
  sim.tick();
  io.emit('state', sim.getState());
}, 2000);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`\n  🌱 EcoFarm Dashboard running at http://localhost:${PORT}\n`);
});
