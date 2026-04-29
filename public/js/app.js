const socket = io();

// DOM Elements
const connectionDot = document.getElementById('connectionDot');
const connectionText = document.getElementById('connectionText');
const simTimeEl = document.getElementById('simTime');
const alertList = document.getElementById('alertList');
const toastContainer = document.getElementById('toastContainer');

// Charts
let moistureChart, predictionChart;

// Setup Navigation
document.querySelectorAll('.nav-item').forEach(item => {
  item.addEventListener('click', (e) => {
    // Update nav classes
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    item.classList.add('active');

    // Show correct page
    const pageId = item.getAttribute('data-page');
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.getElementById(`page-${pageId}`).classList.add('active');

    // Update breadcrumb
    document.getElementById('breadcrumb').textContent = item.querySelector('span').textContent;

    // Mobile menu handling
    if (window.innerWidth <= 768) {
      document.getElementById('sidebar').classList.remove('mobile-open');
    }
    
    // Resize charts if needed
    if (pageId === 'dashboard' && moistureChart) moistureChart.resize();
    if (pageId === 'irrigation' && predictionChart) predictionChart.resize();
  });
});

document.getElementById('menuToggle').addEventListener('click', () => {
  document.getElementById('sidebar').classList.toggle('mobile-open');
});

// Setup Charts
function initCharts() {
  Chart.defaults.color = '#94a3b8';
  Chart.defaults.font.family = "'Inter', sans-serif";

  // Real-time Moisture Chart
  const ctxMoisture = document.getElementById('chartMoisture').getContext('2d');
  moistureChart = new Chart(ctxMoisture, {
    type: 'line',
    data: { labels: [], datasets: [{ label: 'Avg Soil Moisture (%)', data: [], borderColor: '#10b981', backgroundColor: 'rgba(16, 185, 129, 0.1)', borderWidth: 2, fill: true, tension: 0.4 }] },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        y: { min: 0, max: 80, grid: { color: '#475569' } },
        x: { grid: { display: false }, ticks: { maxTicksLimit: 8 } }
      },
      animation: false
    }
  });

  // XGBoost Prediction Chart
  const ctxPrediction = document.getElementById('chartPrediction').getContext('2d');
  predictionChart = new Chart(ctxPrediction, {
    type: 'line',
    data: {
      labels: [],
      datasets: [
        { label: 'Current Moisture', data: [], borderColor: '#3b82f6', borderWidth: 2, tension: 0.4 },
        { label: 'Predicted (t+60m)', data: [], borderColor: '#8b5cf6', borderDash: [5, 5], borderWidth: 2, tension: 0.4 }
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { position: 'top', labels: { usePointStyle: true, boxWidth: 8 } },
        annotation: {
          annotations: {
            line1: { type: 'line', yMin: 30, yMax: 30, borderColor: '#ef4444', borderWidth: 1, borderDash: [2, 2], label: { content: 'θ_low (30%)', display: true, position: 'end' } },
            line2: { type: 'line', yMin: 50, yMax: 50, borderColor: '#10b981', borderWidth: 1, borderDash: [2, 2], label: { content: 'θ_high (50%)', display: true, position: 'end' } }
          }
        }
      },
      scales: {
        y: { min: 10, max: 70, grid: { color: '#475569' } },
        x: { grid: { display: false }, ticks: { maxTicksLimit: 6 } }
      },
      animation: false
    }
  });
}

// Socket Events
socket.on('connect', () => {
  connectionDot.className = 'status-dot online';
  connectionText.textContent = 'Connected';
});

socket.on('disconnect', () => {
  connectionDot.className = 'status-dot offline';
  connectionText.textContent = 'Disconnected';
});

let lastAlertId = null;

socket.on('state', (state) => {
  // Update Topbar
  simTimeEl.textContent = state.simTimeFormatted;

  // Update Dashboard Stats
  document.getElementById('waterSaved').textContent = `${state.irrigation.waterSaved}%`;
  document.getElementById('nodeUptime').textContent = `${state.systemStats.avgUptime}%`;
  document.getElementById('pumpCycles').textContent = state.irrigation.pumpCycles;

  // Update Mini Cards
  state.nodes.forEach((node, i) => {
    document.getElementById(`mn${i+1}`).textContent = `${node.sensors.soilMoisture.toFixed(1)}%`;
  });

  // Update Charts
  if (state.moistureHistory.length > 0) {
    const labels = state.moistureHistory.map(h => h.time);
    const mData = state.moistureHistory.map(h => h.value);
    const pData = state.predictionHistory.map(h => h.value);
    
    moistureChart.data.labels = labels;
    moistureChart.data.datasets[0].data = mData;
    moistureChart.update();

    predictionChart.data.labels = labels;
    predictionChart.data.datasets[0].data = mData;
    predictionChart.data.datasets[1].data = pData;
    predictionChart.update();
  }

  // Update Alerts
  if (state.alerts.length > 0 && state.alerts[0].id !== lastAlertId) {
    alertList.innerHTML = state.alerts.map(a => `
      <div class="alert-item ${a.type}">
        <div class="alert-icon"><i class="fas fa-${getAlertIcon(a.type)}"></i></div>
        <div class="alert-content">
          <div class="alert-msg">${a.message}</div>
          <div class="alert-time">${a.time}</div>
        </div>
      </div>
    `).join('');
    
    // Show toast for new alert if it's not the first load
    if (lastAlertId !== null) {
      showToast(state.alerts[0]);
    }
    lastAlertId = state.alerts[0].id;
  }

  // Update Sensor Page
  renderSensors(state.nodes);

  // Update Irrigation Page
  updateIrrigation(state);

  // Update Disease Page
  updateDisease(state.diseaseScans);

  // Update Energy Page
  updateEnergy(state);
});

function getAlertIcon(type) {
  switch(type) {
    case 'success': return 'check-circle';
    case 'warning': return 'exclamation-triangle';
    case 'danger': return 'times-circle';
    default: return 'info-circle';
  }
}

function showToast(alert) {
  const toast = document.createElement('div');
  toast.className = `toast ${alert.type}`;
  toast.innerHTML = `
    <i class="fas fa-${getAlertIcon(alert.type)}"></i>
    <div>${alert.message}</div>
    <i class="fas fa-times toast-close" onclick="this.parentElement.remove()"></i>
  `;
  toastContainer.appendChild(toast);
  setTimeout(() => { if(toastContainer.contains(toast)) toast.remove(); }, 5000);
}

function renderSensors(nodes) {
  const container = document.getElementById('sensorCards');
  container.innerHTML = nodes.map(node => `
    <div class="node-card">
      <div class="node-header">
        <div class="node-title"><i class="fas fa-microchip"></i> ${node.name}</div>
        <div class="node-status ${node.status === 'sleeping' ? 'sleeping' : ''}">
          <i class="fas fa-${node.status === 'sleeping' ? 'moon' : 'bolt'}"></i> ${node.status.toUpperCase()}
        </div>
      </div>
      <div class="node-body sensor-grid">
        <div class="sensor-item"><div class="sensor-label"><i class="fas fa-tint"></i> Soil Moisture</div><div class="sensor-val">${node.sensors.soilMoisture.toFixed(1)}%</div></div>
        <div class="sensor-item"><div class="sensor-label"><i class="fas fa-thermometer-half"></i> Temp</div><div class="sensor-val">${node.sensors.temperature.toFixed(1)}°C</div></div>
        <div class="sensor-item"><div class="sensor-label"><i class="fas fa-water"></i> Humidity</div><div class="sensor-val">${node.sensors.humidity.toFixed(0)}%</div></div>
        <div class="sensor-item"><div class="sensor-label"><i class="fas fa-sun"></i> Light</div><div class="sensor-val">${(node.sensors.light/1000).toFixed(1)}k lx</div></div>
      </div>
      <div class="node-footer">
        <span><i class="fas fa-battery-half"></i> ${node.battery.soc.toFixed(0)}% (${node.battery.voltage.toFixed(2)}V)</span>
        <span>Uptime: ${node.uptime.toFixed(1)}%</span>
      </div>
    </div>
  `).join('');
}

function updateIrrigation(state) {
  const pump = state.pump;
  const irr = state.irrigation;
  
  // Update UI Elements
  const ring = document.getElementById('pumpRing');
  const statusText = document.getElementById('pumpStatusText');
  if (pump.status === 'on') {
    ring.classList.add('on');
    statusText.classList.add('on');
    statusText.textContent = 'ON';
  } else {
    ring.classList.remove('on');
    statusText.classList.remove('on');
    statusText.textContent = 'OFF';
  }

  // Gauges
  document.getElementById('moistureGauge').style.width = `${Math.min(100, (irr.avgMoisture/70)*100)}%`;
  document.getElementById('moistureVal').textContent = `${irr.avgMoisture.toFixed(1)}%`;
  
  document.getElementById('predGauge').style.width = `${Math.min(100, (irr.predictedMoisture/70)*100)}%`;
  document.getElementById('predVal').textContent = `${irr.predictedMoisture.toFixed(1)}%`;

  // Stats
  document.getElementById('waterStats').innerHTML = `
    <div style="display:flex; justify-content:space-between; margin-bottom:12px; font-size:14px;">
      <span style="color:var(--text-muted)">Total Consumed:</span>
      <strong style="font-size:18px">${irr.waterConsumed} L</strong>
    </div>
    <div style="display:flex; justify-content:space-between; font-size:14px;">
      <span style="color:var(--text-muted)">Pump Cycles:</span>
      <strong>${irr.pumpCycles}</strong>
    </div>
  `;
}

function updateDisease(scans) {
  if (scans.length === 0) return;
  const latest = scans[0];
  
  // Update Field Grid
  latest.zones.forEach(z => {
    const el = document.getElementById(`zone-${z.zone}`);
    el.className = `field-zone ${z.status}`;
    el.querySelector('.zone-status').innerHTML = z.status === 'healthy' ? '<i class="fas fa-check"></i>' : '<i class="fas fa-biohazard"></i>';
    el.querySelector('.zone-conf').textContent = `Conf: ${(z.confidence * 100).toFixed(0)}%`;
  });

  // History List
  document.getElementById('scanHistory').innerHTML = scans.map(s => `
    <div style="display:flex; justify-content:space-between; padding:12px; background:var(--bg-card); border-radius:8px; margin-bottom:8px; font-size:13px;">
      <div><strong>Scan #${s.id}</strong> <span style="color:var(--text-muted)">${s.timeLabel}</span></div>
      <div>Acc: ${(s.overallAccuracy*100).toFixed(1)}%</div>
    </div>
  `).join('');
}

function updateEnergy(state) {
  document.getElementById('avgPower').textContent = `${state.systemStats.avgPower} mW`;
  document.getElementById('minSoC').textContent = `>${Math.min(...state.nodes.map(n => n.battery.soc)).toFixed(0)}%`;
  
  const container = document.getElementById('energyCards');
  container.innerHTML = state.nodes.map(node => `
    <div class="node-card">
      <div class="node-header">
        <div class="node-title">${node.name} Power Profile</div>
      </div>
      <div class="node-body">
        <div style="margin-bottom:16px;">
          <div style="display:flex; justify-content:space-between; margin-bottom:4px; font-size:13px;">
            <span style="color:var(--text-muted)">Battery SoC</span>
            <strong>${node.battery.soc.toFixed(1)}%</strong>
          </div>
          <div class="gauge-bar"><div class="gauge-fill" style="width:${node.battery.soc}%; background:${node.battery.soc < 30 ? '#ef4444' : '#10b981'}"></div></div>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; text-align:center;">
          <div style="background:rgba(255,255,255,0.05); padding:10px; border-radius:6px;">
            <div style="font-size:11px; color:var(--text-muted)">Solar In</div>
            <div style="font-weight:bold; font-family:monospace; margin-top:4px;">${node.battery.solarVoltage.toFixed(2)} V</div>
          </div>
          <div style="background:rgba(255,255,255,0.05); padding:10px; border-radius:6px;">
            <div style="font-size:11px; color:var(--text-muted)">V_bat</div>
            <div style="font-weight:bold; font-family:monospace; margin-top:4px;">${node.battery.voltage.toFixed(2)} V</div>
          </div>
        </div>
        <div style="margin-top:16px; font-size:12px; text-align:center;">
          Duty Cycle Mode: <span style="color:var(--accent-purple); font-weight:bold">${node.dutyCycle.replace('_',' ').toUpperCase()}</span>
        </div>
      </div>
    </div>
  `).join('');
}

// Pump Controls
document.getElementById('btnPumpOn').addEventListener('click', () => {
  fetch('/api/pump', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'on' })
  });
});

document.getElementById('btnPumpOff').addEventListener('click', () => {
  fetch('/api/pump', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'off' })
  });
});

// Initialize
initCharts();
