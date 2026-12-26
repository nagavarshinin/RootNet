import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Car,
  CheckCircle2,
  Clock,
  LayoutDashboard,
  Menu,
  RefreshCw,
  ShieldCheck,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { MobileLayout } from '../layouts/MobileLayout';
import type { OwnerTab } from '../components/MobileBottomNav';
import { HealthScoreGauge } from '../components/HealthScoreGauge';
import { VoiceAssistant, type OwnerAssistantAction } from '../components/VoiceAssistant';
import { Modal } from '../components/Modal';
import { RealtimeFallback } from '../components/RealtimeFallback';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { useRealtime } from '../context/useRealtime';
import { StatusBadge } from '../components/StatusBadge';
import { mapSeverityToStatus } from '../utils/severity';

function getFriendlyStatusText(score: number): string {
  if (score >= 80) return 'Everything looks good. Safe to drive.';
  if (score >= 45) return 'A few checks recommended soon.';
  return 'Needs attention soon. Book a checkup.';
}

export const OwnerApp: React.FC = () => {
  const navigate = useNavigate();
  const { snapshot, connectionStatus, createAppointment, runDiagnostics, refresh } = useRealtime();

  const [activeTab, setActiveTab] = useState<OwnerTab>('home');
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);
  const [bookingDate, setBookingDate] = useState('');
  const [isBooked, setIsBooked] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [isFaultDetailOpen, setIsFaultDetailOpen] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [checkMessage, setCheckMessage] = useState<string | null>(null);

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  if (!snapshot || snapshot.vehicles.length === 0) {
    return (
      <MobileLayout
        activeTab={activeTab}
        onTabChange={setActiveTab}
        isDrawerOpen={isDrawerOpen}
        onCloseDrawer={() => setIsDrawerOpen(false)}
      >
        <div className="p-6">
          <div className="flex items-center justify-between mb-4">
            <button
              type="button"
              onClick={handleBack}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-text-secondary hover:text-text-primary transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
            <button
              type="button"
              onClick={() => setIsDrawerOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-lg text-text-secondary hover:text-text-primary hover:bg-bg-surface transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
          <RealtimeFallback />
        </div>
      </MobileLayout>
    );
  }

  const myVehicle =
    snapshot.vehicles.find((v) => v.id === selectedVehicleId) || snapshot.vehicles[0];
  const activeFault = myVehicle.faults[0];
  const isLive = connectionStatus === 'connected';
  const availableTechCount = snapshot.technicians.filter((t) => t.status === 'available').length;
  const myAppointments = snapshot.appointments.filter(
    (a) => a.vehicleId === myVehicle.id || a.vehicle.toLowerCase() === myVehicle.name.toLowerCase()
  );
  const otherAppointments = snapshot.appointments.filter(
    (a) => !(a.vehicleId === myVehicle.id || a.vehicle.toLowerCase() === myVehicle.name.toLowerCase())
  );

  const handleRunHealthCheck = async (): Promise<string> => {
    setIsChecking(true);
    setCheckMessage(null);
    try {
      await runDiagnostics(myVehicle.id);
      const message = `Health check complete for ${myVehicle.name}. Updated live from server.`;
      setCheckMessage(message);
      return message;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to run health check right now.';
      setCheckMessage(msg);
      return msg;
    } finally {
      setIsChecking(false);
    }
  };

  const handleAssistantAction = async (action: OwnerAssistantAction): Promise<string | void> => {
    switch (action) {
      case 'open-booking':
        setBookingError(null);
        setIsBookingModalOpen(true);
        return;
      case 'run-diagnostics':
        return handleRunHealthCheck();
      case 'tab-home':
        setActiveTab('home');
        return;
      case 'tab-vehicle':
        setActiveTab('vehicle');
        return;
      case 'tab-service':
        setActiveTab('service');
        return;
      case 'tab-profile':
        setActiveTab('profile');
        return;
    }
  };

  const handleBookService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingDate) return;

    const formattedTime = new Date(bookingDate).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });

    try {
      await createAppointment({
        time: formattedTime,
        vehicle: myVehicle.name,
        vehicleId: myVehicle.id,
        serviceType: activeFault?.title || 'General Checkup',
      });
      setBookingError(null);
      setIsBooked(true);
      setTimeout(() => {
        setIsBooked(false);
        setIsBookingModalOpen(false);
        setBookingDate('');
      }, 1500);
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : 'Unable to schedule service');
    }
  };

  return (
    <MobileLayout
      activeTab={activeTab}
      onTabChange={setActiveTab}
      isDrawerOpen={isDrawerOpen}
      onCloseDrawer={() => setIsDrawerOpen(false)}
    >
      <div className="p-6 space-y-6">
        {/* Shared Mobile Top Bar with Back Button */}
        <div className="flex items-center justify-between pt-1">
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-pill bg-bg-surface border border-border-subtle text-xs font-bold text-text-secondary hover:text-text-primary hover:border-accent-primary/40 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>

          <div className="flex items-center gap-2">
            <ConnectionBadge status={connectionStatus} className="text-[10px] py-0.5 px-2" />
            <button
              type="button"
              onClick={() => setIsDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1.5 rounded-lg bg-bg-surface border border-border-subtle text-text-secondary hover:text-text-primary"
            >
              <Menu className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* HOME TAB */}
        {activeTab === 'home' && (
          <div className="space-y-6">
            <div className="flex justify-between items-start">
              <div>
                <div className="text-[10px] font-bold text-text-secondary uppercase tracking-wider mb-1 flex items-center gap-1.5">
                  <div className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-status-healthy animate-pulse' : 'bg-status-warning'}`} />
                  {myVehicle.name} ({myVehicle.licensePlate})
                </div>
                <h1 className="text-3xl font-bold text-text-primary leading-tight">My Car<br />Health</h1>
              </div>
              <div className="w-12 h-12 rounded-full bg-bg-surface border-2 border-border-subtle overflow-hidden flex-shrink-0">
                <img src="https://api.dicebear.com/7.x/avataaars/svg?seed=Alex" alt="Owner" className="w-full h-full object-cover" />
              </div>
            </div>

            <div className="flex flex-col items-center justify-center py-2">
              <HealthScoreGauge score={myVehicle.healthScore} size={210} />
              <p className="text-text-secondary text-sm text-center mt-3 max-w-[260px]">
                {getFriendlyStatusText(myVehicle.healthScore)}
              </p>
            </div>

            {activeFault ? (
              <div
                onClick={() => setIsFaultDetailOpen(true)}
                className="bg-bg-surface p-5 rounded-card border-l-4 border-l-status-critical border-y border-r border-y-border-subtle border-r-border-subtle cursor-pointer hover:bg-bg-surface-hover transition-colors"
              >
                <div className="flex items-start gap-3 mb-3">
                  <AlertTriangle className="w-6 h-6 text-status-critical flex-shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-text-primary font-bold text-base leading-tight">{activeFault.title}</h3>
                    <p className="text-text-secondary text-sm mt-1">{activeFault.description}</p>
                  </div>
                </div>

                <div className="flex items-center justify-between mt-3">
                  <StatusBadge status={mapSeverityToStatus(activeFault.severity)} />
                  <span className="text-[11px] font-semibold text-text-secondary">
                    Tap for details &rarr;
                  </span>
                </div>
              </div>
            ) : (
              <div className="bg-bg-surface p-4 rounded-card border border-border-subtle flex items-center gap-3">
                <CheckCircle2 className="w-6 h-6 text-status-healthy flex-shrink-0" />
                <div>
                  <h3 className="text-text-primary font-bold text-sm">No Issues Found</h3>
                  <p className="text-text-secondary text-xs mt-0.5">Your vehicle is running normally.</p>
                </div>
              </div>
            )}

            <VoiceAssistant
              vehicle={myVehicle}
              voiceEnabled={voiceEnabled}
              onToggleVoice={() => setVoiceEnabled((prev) => !prev)}
              onAction={handleAssistantAction}
            />

            <button
              type="button"
              onClick={() => {
                setBookingError(null);
                setIsBookingModalOpen(true);
              }}
              className="w-full bg-accent-primary text-bg-primary font-bold py-4 rounded-pill hover:bg-opacity-90 transition-opacity flex items-center justify-center gap-2 text-lg shadow-[0_0_20px_rgba(52,226,122,0.2)] focus:outline-none"
            >
              Book Service Now
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        )}

        {/* VEHICLE TAB */}
        {activeTab === 'vehicle' && (
          <div className="space-y-5">
            <div>
              <h1 className="text-2xl font-bold text-text-primary">My Vehicle</h1>
              <p className="text-text-secondary text-sm mt-1">Switch vehicles or run a live health check.</p>
            </div>

            {/* Vehicle Selector */}
            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-text-secondary">Select Vehicle</p>
              <div className="space-y-2">
                {snapshot.vehicles.map((vehicle) => {
                  const selected = vehicle.id === myVehicle.id;
                  return (
                    <button
                      key={vehicle.id}
                      type="button"
                      onClick={() => {
                        setSelectedVehicleId(vehicle.id);
                        setCheckMessage(null);
                      }}
                      className={`w-full text-left p-3.5 rounded-card border flex items-center justify-between transition-colors ${
                        selected
                          ? 'bg-bg-surface border-accent-primary'
                          : 'bg-bg-surface/60 border-border-subtle hover:bg-bg-surface-hover'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-bg-primary border border-border-subtle flex items-center justify-center">
                          <Car className={`w-5 h-5 ${selected ? 'text-accent-primary' : 'text-text-secondary'}`} />
                        </div>
                        <div>
                          <p className="text-sm font-bold text-text-primary">{vehicle.name}</p>
                          <p className="text-xs text-text-secondary">
                            {vehicle.licensePlate} {vehicle.bay ? `• Bay ${vehicle.bay}` : ''}
                          </p>
                        </div>
                      </div>
                      <span className="text-sm font-bold tabular-nums text-text-primary">
                        {vehicle.healthScore}%
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Selected Vehicle Overview */}
            <div className="bg-bg-surface p-5 rounded-card border border-border-subtle space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold text-text-primary">{myVehicle.name}</h2>
                  <p className="text-xs text-text-secondary mt-0.5">Plate: {myVehicle.licensePlate}</p>
                </div>
                <StatusBadge
                  status={
                    myVehicle.status === 'critical'
                      ? 'critical'
                      : myVehicle.status === 'warning'
                      ? 'warning'
                      : 'healthy'
                  }
                />
              </div>

              <div className="w-full h-2.5 bg-bg-primary rounded-full overflow-hidden border border-border-subtle">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${myVehicle.healthScore}%`,
                    backgroundColor:
                      myVehicle.healthScore < 45
                        ? 'var(--status-critical)'
                        : myVehicle.healthScore < 80
                        ? 'var(--status-warning)'
                        : 'var(--status-healthy)',
                  }}
                />
              </div>

              <button
                type="button"
                onClick={() => void handleRunHealthCheck()}
                disabled={isChecking}
                className="w-full bg-accent-primary text-bg-primary font-bold py-3 rounded-pill hover:bg-opacity-90 transition-opacity flex items-center justify-center gap-2 text-sm disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${isChecking ? 'animate-spin' : ''}`} />
                {isChecking ? 'Checking Vehicle...' : 'Run Health Check'}
              </button>

              {checkMessage && (
                <p className="text-xs text-accent-primary font-semibold text-center">{checkMessage}</p>
              )}
            </div>

            {/* Issues List */}
            <div className="space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-text-secondary">
                Current Issues ({myVehicle.faults.length})
              </p>
              {myVehicle.faults.length === 0 ? (
                <div className="bg-bg-surface p-4 rounded-card border border-border-subtle flex items-center gap-3">
                  <ShieldCheck className="w-5 h-5 text-status-healthy" />
                  <p className="text-sm text-text-secondary">All systems look healthy right now.</p>
                </div>
              ) : (
                myVehicle.faults.map((fault) => (
                  <div
                    key={fault.id}
                    className="bg-bg-surface p-4 rounded-card border border-border-subtle space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-bold text-text-primary">{fault.title}</h3>
                      <StatusBadge status={mapSeverityToStatus(fault.severity)} />
                    </div>
                    <p className="text-xs text-text-secondary">{fault.description}</p>
                    <p className="text-[11px] text-text-secondary">
                      Found at {new Date(fault.detectedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* SERVICE TAB */}
        {activeTab === 'service' && (
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold text-text-primary">Service</h1>
                <p className="text-text-secondary text-sm mt-1">
                  {availableTechCount > 0
                    ? `${availableTechCount} mechanic${availableTechCount > 1 ? 's' : ''} ready to help right now.`
                    : 'All mechanics are busy — book a slot below.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBookingError(null);
                  setIsBookingModalOpen(true);
                }}
                className="px-3.5 py-2 rounded-pill bg-accent-primary text-bg-primary text-xs font-bold hover:bg-opacity-90 transition-opacity flex-shrink-0"
              >
                + Book
              </button>
            </div>

            <div className="space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-text-secondary">
                For {myVehicle.name} ({myAppointments.length})
              </p>
              {myAppointments.length === 0 ? (
                <div className="bg-bg-surface p-5 rounded-card border border-border-subtle text-center space-y-2">
                  <Calendar className="w-6 h-6 text-text-secondary mx-auto" />
                  <p className="text-sm text-text-secondary">No service booked for this vehicle yet.</p>
                </div>
              ) : (
                myAppointments.map((apt) => (
                  <div
                    key={apt.id}
                    className="bg-bg-surface p-4 rounded-card border border-accent-primary/30 space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-text-primary">{apt.serviceType}</h3>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-accent-primary">
                        <Clock className="w-3.5 h-3.5" />
                        {apt.time}
                      </span>
                    </div>
                    <p className="text-xs text-text-secondary">{apt.vehicle} • {apt.status}</p>
                  </div>
                ))
              )}
            </div>

            {otherAppointments.length > 0 && (
              <div className="space-y-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-text-secondary">
                  Other Shop Appointments ({otherAppointments.length})
                </p>
                {otherAppointments.map((apt) => (
                  <div
                    key={apt.id}
                    className="bg-bg-surface/70 p-4 rounded-card border border-border-subtle flex items-center justify-between gap-2"
                  >
                    <div>
                      <p className="text-sm font-semibold text-text-primary">{apt.vehicle}</p>
                      <p className="text-xs text-text-secondary">{apt.serviceType}</p>
                    </div>
                    <span className="text-xs font-medium text-text-secondary flex-shrink-0">{apt.time}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* PROFILE TAB */}
        {activeTab === 'profile' && (
          <div className="space-y-5">
            <div className="bg-bg-surface p-5 rounded-card border border-border-subtle flex items-center gap-4">
              <div className="w-16 h-16 rounded-full bg-bg-primary border-2 border-accent-primary/40 overflow-hidden flex-shrink-0">
                <img src="https://api.dicebear.com/7.x/avataaars/svg?seed=Alex" alt="Owner" className="w-full h-full object-cover" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-text-primary">Vehicle Owner</h1>
                <p className="text-xs text-text-secondary mt-0.5">
                  Active: {myVehicle.name} ({myVehicle.licensePlate})
                </p>
              </div>
            </div>

            {/* Settings */}
            <div className="bg-bg-surface rounded-card border border-border-subtle overflow-hidden divide-y divide-border-subtle">
              <button
                type="button"
                onClick={() => setVoiceEnabled((prev) => !prev)}
                className="w-full p-4 flex items-center justify-between hover:bg-bg-surface-hover transition-colors text-left"
              >
                <div className="flex items-center gap-3">
                  {voiceEnabled ? (
                    <Volume2 className="w-5 h-5 text-accent-primary" />
                  ) : (
                    <VolumeX className="w-5 h-5 text-text-secondary" />
                  )}
                  <div>
                    <p className="text-sm font-semibold text-text-primary">Spoken Voice Replies</p>
                    <p className="text-xs text-text-secondary">
                      {voiceEnabled ? 'Assistant speaks answers out loud' : 'Text-only replies'}
                    </p>
                  </div>
                </div>
                <span className={`text-xs font-bold ${voiceEnabled ? 'text-status-healthy' : 'text-text-secondary'}`}>
                  {voiceEnabled ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void refresh()}
                className="w-full p-4 flex items-center justify-between hover:bg-bg-surface-hover transition-colors text-left"
              >
                <div className="flex items-center gap-3">
                  <RefreshCw className="w-5 h-5 text-text-secondary" />
                  <div>
                    <p className="text-sm font-semibold text-text-primary">Refresh Live Data</p>
                    <p className="text-xs text-text-secondary">
                      Updated {new Date(snapshot.updatedAt).toLocaleTimeString()}
                    </p>
                  </div>
                </div>
                <ConnectionBadge status={connectionStatus} className="text-[10px] py-0.5 px-2" />
              </button>
            </div>

            {/* Switch Views */}
            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-text-secondary">Switch App View</p>
              <Link
                to="/oem"
                className="bg-bg-surface p-4 rounded-card border border-border-subtle hover:border-accent-primary/40 flex items-center justify-between transition-colors"
              >
                <div className="flex items-center gap-3">
                  <LayoutDashboard className="w-5 h-5 text-accent-primary" />
                  <div>
                    <p className="text-sm font-bold text-text-primary">OEM Dashboard</p>
                    <p className="text-xs text-text-secondary">Overview of all vehicles</p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-text-secondary" />
              </Link>
              <Link
                to="/service"
                className="bg-bg-surface p-4 rounded-card border border-border-subtle hover:border-accent-primary/40 flex items-center justify-between transition-colors"
              >
                <div className="flex items-center gap-3">
                  <Wrench className="w-5 h-5 text-accent-primary" />
                  <div>
                    <p className="text-sm font-bold text-text-primary">Service Center</p>
                    <p className="text-xs text-text-secondary">Mechanics & repair schedule</p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-text-secondary" />
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* Booking Modal */}
      <Modal isOpen={isBookingModalOpen} onClose={() => setIsBookingModalOpen(false)} title="Schedule Service">
        {isBooked ? (
          <div className="text-center py-8">
            <div className="w-16 h-16 bg-status-healthy/20 text-status-healthy rounded-full flex items-center justify-center mx-auto mb-4">
              <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h3 className="text-xl font-bold text-text-primary mb-2">Service Confirmed</h3>
            <p className="text-text-secondary">Your appointment has been sent to the Service Center.</p>
          </div>
        ) : (
          <form onSubmit={(e) => void handleBookService(e)} className="space-y-4">
            <p className="text-sm text-text-secondary mb-4">
              Booking service for <strong>{myVehicle.name} ({myVehicle.licensePlate})</strong> for{' '}
              <strong>{activeFault?.title || 'General Checkup'}</strong>.
            </p>
            {bookingError && <p className="text-status-critical text-sm font-semibold">{bookingError}</p>}
            <div>
              <label className="block text-text-secondary text-xs font-bold uppercase tracking-wider mb-2">Select Date & Time</label>
              <input
                type="datetime-local"
                value={bookingDate}
                onChange={(e) => setBookingDate(e.target.value)}
                className="w-full bg-bg-primary border border-border-subtle rounded-lg px-4 py-3 text-text-primary focus:outline-none focus:border-accent-primary transition-colors"
                required
              />
            </div>

            <button type="submit" className="w-full bg-accent-primary text-bg-primary font-bold py-3 rounded-pill hover:bg-opacity-90 transition-opacity mt-4">
              Confirm Booking
            </button>
          </form>
        )}
      </Modal>

      {/* Fault Detail Modal */}
      <Modal isOpen={isFaultDetailOpen} onClose={() => setIsFaultDetailOpen(false)} title="Issue Details">
        {activeFault && (
          <div className="space-y-4">
            <h3 className="text-lg font-bold text-text-primary">{activeFault.title}</h3>
            <StatusBadge status={mapSeverityToStatus(activeFault.severity)} />
            <p className="text-text-secondary text-sm">{activeFault.description}</p>
            <p className="text-xs text-text-secondary">
              Vehicle: {myVehicle.name} ({myVehicle.licensePlate}) • Reported{' '}
              {new Date(activeFault.detectedAt).toLocaleString()}
            </p>
            <button
              type="button"
              onClick={() => {
                setIsFaultDetailOpen(false);
                setIsBookingModalOpen(true);
              }}
              className="w-full bg-accent-primary text-bg-primary font-bold py-3 rounded-pill hover:bg-opacity-90 transition-opacity"
            >
              Book Service for This Issue
            </button>
          </div>
        )}
      </Modal>
    </MobileLayout>
  );
};

export default OwnerApp;
