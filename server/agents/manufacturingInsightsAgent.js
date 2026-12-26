const RECOMMENDATIONS = {
  battery_thermal: 'Audit battery module thermal paste uniformity and BMS active cooling thresholds.',
  coolant_restriction: 'Inspect coolant valve supplier tolerances and flush debris traps in intake units.',
  powertrain_vibration: 'Tighten drivetrain bearing balancing QA and evaluate motor mount damping.',
  pressure_drop: 'Review hydraulic seal supplier batch and pressure sensor calibration SOP.',
  sensor_drift: 'Roll out automated cross-channel drift diagnostics and re-verify sensor harness shielding.',
};

export const manufacturingInsightsAgent = {
  name: 'Manufacturing Insights Agent',

  generateReport(repo) {
    const openFaults = repo.db.prepare('SELECT * FROM faults').all();
    const feedback = repo.getFeedback(50);

    if (openFaults.length === 0) {
      return repo.insertManufacturingReport({
        title: 'Fleet Quality Snapshot — No Recurring Defects',
        recurringDefect: 'none',
        affectedCount: 0,
        severity: 'low',
        recommendation: 'Continue monitoring incoming vehicle telemetry. No defect spike detected.',
        metrics: {
          totalFaults: 0,
          negativeFeedbackCount: feedback.filter((f) => f.sentiment === 'negative').length,
        },
      });
    }

    const counts = new Map();
    const affectedVehiclesByCat = new Map();
    for (const f of openFaults) {
      counts.set(f.category, (counts.get(f.category) || 0) + 1);
      if (!affectedVehiclesByCat.has(f.category)) {
        affectedVehiclesByCat.set(f.category, new Set());
      }
      affectedVehiclesByCat.get(f.category).add(f.vehicle_id);
    }

    const [topCategory, topCount] = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0];
    const affectedCount = affectedVehiclesByCat.get(topCategory)?.size || 1;
    const readable = topCategory.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    const severity = topCount >= 3 ? 'critical' : topCount >= 2 ? 'high' : 'medium';

    return repo.insertManufacturingReport({
      title: `Recurring Defect Analysis: ${readable}`,
      recurringDefect: topCategory,
      affectedCount,
      severity,
      recommendation:
        RECOMMENDATIONS[topCategory] ||
        'Review affected vehicle logs and inspect component tolerances with engineering.',
      metrics: {
        totalFaults: openFaults.length,
        topCategoryCount: topCount,
        categoryBreakdown: Object.fromEntries(counts.entries()),
        negativeFeedbackCount: feedback.filter((f) => f.sentiment === 'negative').length,
        avgRating:
          feedback.length > 0
            ? Number((feedback.reduce((s, f) => s + f.rating, 0) / feedback.length).toFixed(2))
            : null,
      },
    });
  },
};
