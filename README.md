# 🌱 EcoFarm: Smart Agriculture IoT Dashboard

EcoFarm is an advanced, simulated IoT dashboard for precision agriculture. Based on cutting-edge research, it integrates machine learning for predictive irrigation, drone-based image fusion for disease detection, and energy-autonomous hardware simulations.

## ✨ Key Features

*   **EcoFarm-Irr (Smart Irrigation):** Uses a simulated XGBoost machine learning model to predict soil moisture 60 minutes into the future. It automatically controls watering pumps based on hysteresis bounds ($\theta_{low}$ = 30%, $\theta_{high}$ = 50%) to maximize water savings.
*   **EcoFarm-Disease (UAV Fusion):** Simulates a late-fusion architecture that combines aerial drone (UAV) multispectral imagery with ground-level sensor data (temperature, humidity) to accurately detect crop diseases.
*   **EcoFarm-Node (Energy Management):** Simulates solar-powered field sensors that use an adaptive duty-cycle algorithm. The sensors intelligently sleep or increase sampling frequency based on real-time solar input and battery State-of-Charge (SoC).
*   **Real-time Dashboard:** A responsive, dark-mode frontend built with vanilla CSS and Chart.js, providing live, ticking data updates via WebSockets.

## 🚀 Getting Started

### Prerequisites
*   [Node.js](https://nodejs.org/) (v14 or higher)
*   npm (Node Package Manager)

### Installation

1.  Clone the repository or navigate to the project directory:
    ```bash
    cd ecoFarm
    ```

2.  Install the required dependencies (`express` and `socket.io`):
    ```bash
    npm install
    ```

3.  Start the application server:
    ```bash
    npm start
    ```

4.  Open your web browser and navigate to:
    ```
    http://localhost:3000
    ```

## 🛠️ Project Structure

*   `server.js`: The main backend file. It serves the HTML files, manages the WebSockets, and runs the continuous time-tick simulation engine.
*   `public/index.html`: The main dashboard UI, featuring 6 distinct views (Dashboard, Sensors, Irrigation, Disease, Energy, Architecture).
*   `public/css/style.css`: Contains the design system, using modern glassmorphism and smooth CSS transitions.
*   `public/js/app.js`: Handles frontend logic, WebSockets state ingestion, Chart.js rendering, and DOM updates.

## 🕹️ Simulation Controls

*   **Live Clock:** The simulation runs at an accelerated pace (every few seconds equates to 5 minutes of simulated time).
*   **Manual Pump Override:** On the "Smart Irrigation" page, you can click "Force ON" or "Force OFF" to override the AI and watch how the soil moisture graph responds in real-time.

## 📚 Acknowledgements
This project was built to simulate the findings and architecture of the "EcoFarm" research paper, focusing on edge-deployed ML and adaptive IoT power management.
