import React, { useMemo, useState } from 'react';
import {
  Car,
  AlertTriangle,
  Brain,
  FileText,
  CheckCircle2,
  AlertCircle,
  Wrench,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { HealthScoreGauge } from '../components/HealthScoreGauge';
import { StatCard } from '../components/StatCard';
import { AIInsightCard } from '../components/AIInsightCard';
import { AlertCard } from '../components/AlertCard';
import { ChartCard } from '../components/ChartCard';
import { VehicleCard } from '../components/VehicleCard';
import { StatusBadge } from '../components/StatusBadge';
import { Modal } from '../components/Modal';
import { RealtimeFallback } from '../components/RealtimeFallback';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
} from 'recharts';
import { useRealtime } from '../context/useRealtime';
import type { ActivityType, AlertItem, Vehicle } from '../types/domain';

type DashboardSection = 'overview' | 'vehicles' | 'alerts' | 'activity';
type AlertFilter = 'all' | 'critical' | 'warning' | 'info' | 'done';
type ChartView = 'both' | 'trend' | 'problems';

function getActivityVisual(type: ActivityType) {
  switch (type) {
    case 'ota':
      return { icon: CheckCircle2, color: 'text-status-healthy' };
    case 'fault':
      return { icon: AlertCircle, color: 'text-status-critical' };
    case 'service':
      return { icon: Wrench, color: 'text-status-info' };
    default:
      return { icon: FileText, color: 'text-text-secondary' };
  }
}

function getPlainFleetSummary(score: number): string {
  if (score >= 90) return 'Great shape — almost all cars are running smoothly.';
  if (score >= 75) return 'Mostly healthy — a few cars need routine checks.';
  return 'Attention needed — several cars should be inspected soon.';
}

function getFriendlyVehicleNote(vehicle: Vehicle): string {
  if (vehicle.healthScore >= 80) return 'Running smoothly with no urgent issues.';
  if (vehicle.healthScore >= 45) return 'Should be checked soon so a small issue does not grow.';
  return 'Needs urgent attention before normal driving.';
}

export const OemDashboard: React.FC = () => {
  const { snapshot, searchQuery, setSearchQuery, acknowledgeAlert, runDiagnostics } = useRealtime();

  const [section, setSection] = useState<DashboardSection>('overview');
  const [alertFilter, setAlertFilter] = useState<AlertFilter>('all');
  const [chartView, setChartView] = useState<ChartView>('both');

  const [selectedAlert, setSelectedAlert] = useState<AlertItem | null>(null);
  const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null);
  const [isInsightOpen, setIsInsightOpen] = useState(false);
  const [isRunningCheck, setIsRunningCheck] = useState(false);

  const q = searchQuery.trim().toLowerCase();

  const filteredAlerts = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.alerts.filter((a) => {
      if (alertFilter === 'done') {
        if (!a.acknowledged) return false;
      } else {
        if (a.acknowledged) return false;
        if (alertFilter !== 'all' && a.severity !== alertFilter) return false;
      }
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.target.toLowerCase().includes(q) ||
        a.subtitle.toLowerCase().includes(q)
      );
    });
  }, [snapshot, alertFilter, q]);

  const filteredVehicles = useMemo(() => {
    if (!snapshot) return [];
    if (!q) return snapshot.vehicles;
    return snapshot.vehicles.filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        v.licensePlate.toLowerCase().includes(q) ||
        v.faults.some((f) => f.title.toLowerCase().includes(q))
    );
  }, [snapshot, q]);

  if (!snapshot) {
    return (
      <DashboardLayout>
        <RealtimeFallback />
      </DashboardLayout>
    );
  }

  const { fleetStats, healthTrend, faultCategories, aiInsight, recentActivity, vehicles, updatedAt } = snapshot;
  const insightVehicle = vehicles.find((v) => v.id === aiInsight.vehicleId);
  const activeVehicleModalData = selectedVehicle
    ? vehicles.find((v) => v.id === selectedVehicle.id) || selectedVehicle
    : null;
  const urgentVehicle = vehicles.find((v) => v.status === 'critical') || vehicles.find((v) => v.faults.length > 0);
  const openAlertsCount = snapshot.alerts.filter((a) => !a.acknowledged).length;

  const handleAcknowledge = async (alertId: string) => {
    await acknowledgeAlert(alertId);
    setSelectedAlert(null);
  };

  const handleRunVehicleCheck = async (vehicleId: string) => {
    setIsRunningCheck(true);
    try {
      await runDiagnostics(vehicleId);
    } finally {
      setIsRunningCheck(false);
    }
  };

  const sectionTabs: { id: DashboardSection; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'vehicles', label: `Vehicles (${vehicles.length})` },
    { id: 'alerts', label: `Alerts (${openAlertsCount})` },
    { id: 'activity', label: 'Recent Updates' },
  ];

  const alertFilterOptions: { id: AlertFilter; label: string }[] = [
    { id: 'all', label: 'All Open' },
    { id: 'critical', label: 'Urgent' },
    { id: 'warning', label: 'Warnings' },
    { id: 'info', label: 'Updates' },
    { id: 'done', label: 'Marked Done' },
  ];

  const showOverviewBlock = section === 'overview';
  const showVehiclesBlock = section === 'overview' || section === 'vehicles';
  const showAlertsBlock = section === 'overview' || section === 'alerts';
  const showActivityBlock = section === 'overview' || section === 'activity';

  return (
    <DashboardLayout>
      <div className="space-y-7">
        {/* Friendly Summary Banner + Flexible Section Switcher */}
        <div className="bg-bg-surface p-5 md:p-6 rounded-card border border-border-subtle flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-accent-primary">
              <ShieldCheck className="w-4 h-4" />
              Live Summary • Updated {new Date(updatedAt).toLocaleTimeString()}
            </div>
            <h1 className="text-xl md:text-2xl font-bold text-text-primary">
              {urgentVehicle
                ? `${urgentVehicle.name} (${urgentVehicle.licensePlate}) needs a checkup soon.`
                : 'All tracked cars are running smoothly right now.'}
            </h1>
            <p className="text-sm text-text-secondary">
              {getPlainFleetSummary(fleetStats.fleetHealthScore)}{' '}
              {openAlertsCount > 0
                ? `${openAlertsCount} alert${openAlertsCount > 1 ? 's are' : ' is'} waiting to be reviewed.`
                : 'No open alerts right now.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {urgentVehicle && (
              <button
                type="button"
                onClick={() => setSelectedVehicle(urgentVehicle)}
                className="px-4 py-2.5 rounded-pill bg-accent-primary text-bg-primary text-sm font-bold hover:bg-opacity-90 transition-opacity"
              >
                Check {urgentVehicle.licensePlate}
              </button>
            )}
            <div className="flex flex-wrap bg-bg-primary p-1 rounded-pill border border-border-subtle gap-1">
              {sectionTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSection(tab.id)}
                  className={`px-3.5 py-1.5 rounded-pill text-xs font-bold transition-colors ${
                    section === tab.id
                      ? 'bg-accent-primary text-bg-primary'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Search Reset Notice */}
        {q && (
          <div className="flex items-center justify-between px-4 py-2.5 rounded-lg bg-bg-surface border border-border-subtle text-sm">
            <span className="text-text-secondary">
              Filtering results for <strong className="text-text-primary">&ldquo;{searchQuery}&rdquo;</strong>
            </span>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-accent-primary font-bold text-xs hover:underline"
            >
              Clear search
            </button>
          </div>
        )}

        {/* Top Section: Overall Health & Easy-to-Read Cards */}
        {showOverviewBlock && (
          <div className="flex flex-col lg:flex-row gap-6">
            <div className="flex-shrink-0 flex flex-col items-center justify-center p-6 bg-bg-surface rounded-card border border-border-subtle w-full lg:w-72">
              <h3 className="text-text-secondary text-sm font-semibold uppercase tracking-wider mb-5 w-full text-center">
                Overall Fleet Health
              </h3>
              <HealthScoreGauge score={fleetStats.fleetHealthScore} size={175} />
              <p className="text-xs text-text-secondary text-center mt-4">
                {getPlainFleetSummary(fleetStats.fleetHealthScore)}
              </p>
            </div>

            <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-4">
              <StatCard
                title="Total Vehicles"
                value={fleetStats.totalVehicles.toLocaleString()}
                icon={Car}
                trend={`${vehicles.length} live now`}
                trendUp={true}
                helper="Cars connected to RootNet for automatic health monitoring."
              />
              <StatCard
                title="Need Urgent Help"
                value={fleetStats.criticalCount}
                icon={AlertTriangle}
                trend={fleetStats.criticalCount > 0 ? 'Check soon' : 'All good'}
                trendUp={fleetStats.criticalCount === 0}
                helper="Vehicles with serious warnings that should be inspected first."
              />
              <StatCard
                title="Prediction Accuracy"
                value={`${fleetStats.aiAccuracy}%`}
                icon={Brain}
                trend="Live"
                trendUp={true}
                helper="How often our early warnings correctly spot real car issues."
              />
            </div>
          </div>
        )}

        {/* Live Tracked Vehicles Section */}
        {showVehiclesBlock && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-text-primary text-lg font-bold">Tracked Vehicles</h3>
                <p className="text-xs text-text-secondary">
                  Tap any vehicle to see its status in plain English or run a live check.
                </p>
              </div>
            </div>

            {filteredVehicles.length === 0 ? (
              <div className="bg-bg-surface p-6 rounded-card border border-border-subtle text-center text-sm text-text-secondary">
                No vehicles match &ldquo;{searchQuery}&rdquo;.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredVehicles.map((vehicle) => (
                  <div key={vehicle.id} className="space-y-2">
                    <VehicleCard
                      name={vehicle.name}
                      licensePlate={vehicle.licensePlate}
                      status={vehicle.status}
                      bay={vehicle.bay}
                      onClick={() => setSelectedVehicle(vehicle)}
                    />
                    <div className="px-2 flex items-center justify-between text-xs text-text-secondary">
                      <span>Health: <strong className="text-text-primary">{vehicle.healthScore}%</strong></span>
                      <span>
                        {vehicle.faults.length > 0
                          ? `${vehicle.faults.length} active issue${vehicle.faults.length > 1 ? 's' : ''}`
                          : 'No active issues'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Smart Checkup & Filterable Alerts */}
        {showAlertsBlock && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {showOverviewBlock && (
              <div className="lg:col-span-1">
                <AIInsightCard
                  title={aiInsight.title}
                  confidence={aiInsight.confidence}
                  description={aiInsight.description}
                  rootCause={aiInsight.rootCause}
                  onInvestigate={() => setIsInsightOpen(true)}
                />
              </div>
            )}

            <div className={`${showOverviewBlock ? 'lg:col-span-2' : 'lg:col-span-3'} flex flex-col`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div>
                  <h3 className="text-text-primary font-bold text-lg">Alerts &amp; Warnings</h3>
                  <p className="text-xs text-text-secondary">Filter by urgency or review items already marked done.</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {alertFilterOptions.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setAlertFilter(option.id)}
                      className={`px-3 py-1 rounded-pill text-xs font-bold border transition-colors ${
                        alertFilter === option.id
                          ? 'bg-accent-primary text-bg-primary border-accent-primary'
                          : 'bg-bg-surface text-text-secondary border-border-subtle hover:text-text-primary'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3 flex-1">
                {filteredAlerts.length === 0 ? (
                  <div className="bg-bg-surface p-6 rounded-card border border-border-subtle text-center text-sm text-text-secondary">
                    {alertFilter === 'done'
                      ? 'No alerts have been marked done yet.'
                      : 'Nothing urgent here — everything looks calm.'}
                  </div>
                ) : (
                  filteredAlerts.map((alert) => (
                    <AlertCard
                      key={alert.id}
                      title={alert.title}
                      subtitle={alert.subtitle}
                      icon={AlertTriangle}
                      iconColorClass={
                        alert.severity === 'critical'
                          ? 'text-status-critical'
                          : alert.severity === 'warning'
                          ? 'text-status-warning'
                          : 'text-status-info'
                      }
                      onClick={() => setSelectedAlert(alert)}
                    />
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* Flexible Charts Section */}
        {showOverviewBlock && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-text-primary font-bold text-lg">Health &amp; Problem Charts</h3>
                <p className="text-xs text-text-secondary">Switch layout to inspect trends or top problems up close.</p>
              </div>
              <div className="flex bg-bg-surface p-1 rounded-pill border border-border-subtle gap-1 self-start">
                {(
                  [
                    { id: 'both', label: 'Both' },
                    { id: 'trend', label: 'Health Trend' },
                    { id: 'problems', label: 'Common Problems' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setChartView(mode.id)}
                    className={`px-3 py-1 rounded-pill text-xs font-bold transition-colors ${
                      chartView === mode.id
                        ? 'bg-accent-primary text-bg-primary'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            <div className={`grid grid-cols-1 ${chartView === 'both' ? 'md:grid-cols-2' : ''} gap-6`}>
              {(chartView === 'both' || chartView === 'trend') && (
                <ChartCard title="Health Over the Last 7 Days">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={healthTrend} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                      <XAxis dataKey="day" stroke="var(--text-secondary)" fontSize={12} tickLine={false} axisLine={false} />
                      <YAxis stroke="var(--text-secondary)" fontSize={12} tickLine={false} axisLine={false} domain={['auto', 100]} />
                      <RechartsTooltip
                        contentStyle={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', borderRadius: '8px' }}
                        itemStyle={{ color: 'var(--text-primary)' }}
                      />
                      <Line type="monotone" dataKey="score" stroke="var(--accent-primary)" strokeWidth={3} dot={{ r: 4, fill: 'var(--bg-surface)', strokeWidth: 2 }} activeDot={{ r: 6 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </ChartCard>
              )}

              {(chartView === 'both' || chartView === 'problems') && (
                <ChartCard title="Most Common Problems">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={faultCategories} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                      <XAxis dataKey="name" stroke="var(--text-secondary)" fontSize={12} tickLine={false} axisLine={false} />
                      <YAxis stroke="var(--text-secondary)" fontSize={12} tickLine={false} axisLine={false} />
                      <RechartsTooltip
                        contentStyle={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', borderRadius: '8px' }}
                        cursor={{ fill: 'var(--bg-surface-hover)' }}
                      />
                      <Bar dataKey="value" fill="var(--accent-primary-dim)" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </ChartCard>
              )}
            </div>
          </div>
        )}

        {/* Recent Updates */}
        {showActivityBlock && (
          <div>
            <h3 className="text-text-primary font-bold text-lg mb-3">Recent Updates</h3>
            <div className="bg-bg-surface rounded-card border border-border-subtle overflow-hidden">
              {recentActivity.map((activity, index) => {
                const { icon: Icon, color } = getActivityVisual(activity.type);
                return (
                  <div key={activity.id} className={`flex items-start gap-4 p-4 ${index !== recentActivity.length - 1 ? 'border-b border-border-subtle' : ''}`}>
                    <Icon className={`w-5 h-5 mt-0.5 ${color}`} />
                    <div className="flex-1">
                      <p className="text-sm font-medium text-text-primary">{activity.text}</p>
                      <p className="text-xs text-text-secondary mt-1">{activity.time}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Smart Checkup Detail Modal */}
      <Modal
        isOpen={isInsightOpen}
        onClose={() => setIsInsightOpen(false)}
        title="Smart Checkup Details"
      >
        <div className="space-y-4">
          <p className="text-text-secondary text-sm">
            Here is a simple summary of the highest-priority warning our system noticed.
          </p>
          <div className="bg-bg-primary p-4 rounded-lg border border-border-subtle space-y-2">
            <h4 className="text-text-primary font-bold">{aiInsight.title}</h4>
            <p className="text-status-critical font-semibold text-sm">
              Likely reason: {aiInsight.rootCause}
            </p>
            <ul className="text-sm text-text-secondary list-disc pl-5 space-y-1 pt-2">
              <li>
                Vehicle: {aiInsight.vehicleName} {aiInsight.licensePlate && `(${aiInsight.licensePlate})`}
              </li>
              {insightVehicle && <li>Health right now: {insightVehicle.healthScore}%</li>}
              <li>How sure we are: {aiInsight.confidence}%</li>
              <li>First noticed: {new Date(aiInsight.detectedAt).toLocaleTimeString()}</li>
            </ul>
          </div>
          {insightVehicle && (
            <button
              type="button"
              disabled={isRunningCheck}
              onClick={() => void handleRunVehicleCheck(insightVehicle.id)}
              className="w-full bg-accent-primary text-bg-primary font-bold py-3 rounded-pill hover:bg-opacity-90 transition-opacity inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${isRunningCheck ? 'animate-spin' : ''}`} />
              {isRunningCheck ? 'Checking Vehicle...' : 'Run Live Checkup Now'}
            </button>
          )}
        </div>
      </Modal>

      {/* Vehicle Detail Modal */}
      <Modal
        isOpen={Boolean(activeVehicleModalData)}
        onClose={() => setSelectedVehicle(null)}
        title={activeVehicleModalData?.name || 'Vehicle Details'}
      >
        {activeVehicleModalData && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-sm text-text-secondary">
                License Plate: <strong className="text-text-primary">{activeVehicleModalData.licensePlate}</strong>
                {activeVehicleModalData.bay && ` • Bay ${activeVehicleModalData.bay}`}
              </p>
              <StatusBadge status={activeVehicleModalData.status} />
            </div>

            <div className="bg-bg-primary p-4 rounded-lg border border-border-subtle space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-text-secondary">Health Score</span>
                <span className="text-2xl font-bold tabular-nums text-text-primary">{activeVehicleModalData.healthScore}%</span>
              </div>
              <p className="text-xs text-text-secondary">{getFriendlyVehicleNote(activeVehicleModalData)}</p>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-text-secondary">
                Current Issues ({activeVehicleModalData.faults.length})
              </p>
              {activeVehicleModalData.faults.length === 0 ? (
                <p className="text-sm text-status-healthy font-medium">No problems detected right now.</p>
              ) : (
                activeVehicleModalData.faults.map((fault) => (
                  <div key={fault.id} className="bg-bg-primary p-3 rounded-lg border border-border-subtle">
                    <p className="text-sm font-bold text-text-primary">{fault.title}</p>
                    <p className="text-xs text-text-secondary mt-1">{fault.description}</p>
                  </div>
                ))
              )}
            </div>

            <button
              type="button"
              disabled={isRunningCheck}
              onClick={() => void handleRunVehicleCheck(activeVehicleModalData.id)}
              className="w-full bg-accent-primary text-bg-primary font-bold py-3 rounded-pill hover:bg-opacity-90 transition-opacity inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${isRunningCheck ? 'animate-spin' : ''}`} />
              {isRunningCheck ? 'Checking...' : 'Run Health Check'}
            </button>
          </div>
        )}
      </Modal>

      {/* Alert Detail Modal */}
      <Modal
        isOpen={Boolean(selectedAlert)}
        onClose={() => setSelectedAlert(null)}
        title="Alert Details"
      >
        {selectedAlert && (
          <div className="space-y-4">
            <h4 className="text-text-primary font-bold">{selectedAlert.title}</h4>
            <p className="text-text-secondary text-sm">{selectedAlert.subtitle}</p>
            <p className="text-text-primary text-sm">
              Priority:{' '}
              <span
                className={
                  selectedAlert.severity === 'critical'
                    ? 'text-status-critical font-bold'
                    : selectedAlert.severity === 'warning'
                    ? 'text-status-warning font-bold'
                    : 'text-status-info font-bold'
                }
              >
                {selectedAlert.severity === 'critical'
                  ? 'URGENT'
                  : selectedAlert.severity === 'warning'
                  ? 'WARNING'
                  : 'UPDATE'}
              </span>
            </p>
            {!selectedAlert.acknowledged ? (
              <button
                type="button"
                onClick={() => void handleAcknowledge(selectedAlert.id)}
                className="w-full bg-accent-primary text-bg-primary font-bold py-3 rounded-pill hover:bg-opacity-90 transition-opacity mt-2"
              >
                Mark as Done
              </button>
            ) : (
              <p className="text-sm text-status-healthy font-semibold">Already marked done.</p>
            )}
          </div>
        )}
      </Modal>
    </DashboardLayout>
  );
};

export default OemDashboard;
