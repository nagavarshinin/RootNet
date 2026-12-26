const NOMINAL_BASELINE = {
  temperature_c: { min: 20, max: 55, label: 'Temperature' },
  vibration_mms: { min: 0.4, max: 3.5, label: 'Vibration' },
  rpm: { min: 1000, max: 4500, label: 'RPM' },
  pressure_bar: { min: 2.5, max: 4.0, label: 'Pressure' },
  voltage_v: { min: 382, max: 416, label: 'Battery Voltage' },
  coolant_flow_lpm: { min: 9.0, max: 16.5, label: 'Coolant Flow' },
};

export const dataAnalysisAgent = {
  name: 'Data Analysis Agent',

  async run(state, { repo, mlClient }) {
    const { vehicle, readingInput } = state;
    const savedReading = repo.insertSensorReading(vehicle.id, readingInput);
    const history = repo.getRecentSensorReadings(vehicle.id, 6);

    // Run real scikit-learn models (RandomForest + IsolationForest) via Python worker
    const mlPrediction = await mlClient.predict(readingInput);

    // Identify out-of-range sensors relative to operating envelope
    const outOfRange = [];
    for (const [key, bounds] of Object.entries(NOMINAL_BASELINE)) {
      const value = readingInput[key];
      if (value < bounds.min) {
        outOfRange.push(`${bounds.label} low (${value})`);
      } else if (value > bounds.max) {
        outOfRange.push(`${bounds.label} high (${value})`);
      }
    }

    const avgTemp =
      history.length > 0
        ? Number((history.reduce((s, r) => s + r.temperature_c, 0) / history.length).toFixed(1))
        : readingInput.temperature_c;

    state.reading = savedReading;
    state.mlPrediction = mlPrediction;
    state.anomalies = outOfRange;
    state.rollingAvgTemp = avgTemp;

    return {
      status: 'ok',
      summary: mlPrediction.isAnomaly
        ? `Anomaly detected (score ${mlPrediction.anomalyScore}). ${outOfRange.length ? `Out of range: ${outOfRange.join(', ')}.` : 'Pattern deviates from healthy baseline.'}`
        : `Sensors analyzed (${history.length} recent samples, avg temp ${avgTemp}°C). No IsolationForest anomaly.`,
    };
  },
};
