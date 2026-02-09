import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Settings, Bell, Shield, Palette, Database, Save, ToggleLeft, ToggleRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/contexts/AuthContext';
import { dbUpdate } from '@/lib/firebase';
import { toast } from 'sonner';

const SettingsTab: React.FC = () => {
  const { user, userData, setUserData } = useAuth();
  const [loading, setLoading] = useState(false);
  const [settings, setSettings] = useState({
    collegeName: userData?.collegeName || '',
    emailNotifications: true,
    autoEndSessions: true,
    sessionDuration: 60,
    qrRefreshInterval: 5,
    minAttendanceThreshold: 75,
    enableFaceRecognition: true,
    antiSpoofing: true
  });

  const handleSave = async () => {
    setLoading(true);
    try {
      await dbUpdate(`admins/${user?.uid}`, {
        collegeName: settings.collegeName,
        settings: {
          emailNotifications: settings.emailNotifications,
          autoEndSessions: settings.autoEndSessions,
          sessionDuration: settings.sessionDuration,
          qrRefreshInterval: settings.qrRefreshInterval,
          minAttendanceThreshold: settings.minAttendanceThreshold,
          enableFaceRecognition: settings.enableFaceRecognition,
          antiSpoofing: settings.antiSpoofing
        }
      });

      setUserData({ ...userData, collegeName: settings.collegeName });
      toast.success('Settings saved successfully!');
    } catch (error) {
      console.error('Settings save error:', error);
      toast.error('Failed to save settings');
    } finally {
      setLoading(false);
    }
  };

  const ToggleSwitch = ({ enabled, onToggle }: { enabled: boolean; onToggle: () => void }) => (
    <button
      onClick={onToggle}
      className={`relative w-12 h-6 rounded-full transition-colors ${
        enabled ? 'bg-primary' : 'bg-muted'
      }`}
    >
      <div
        className={`absolute w-5 h-5 bg-white rounded-full top-0.5 transition-transform ${
          enabled ? 'translate-x-6' : 'translate-x-0.5'
        }`}
      />
    </button>
  );

  return (
    <div className="space-y-6">
      {/* General Settings */}
      <div className="glass rounded-2xl p-6 border border-border/50">
        <div className="flex items-center gap-2 mb-6">
          <Settings className="w-5 h-5 text-primary" />
          <h3 className="text-lg font-bold text-foreground">General Settings</h3>
        </div>
        
        <div className="space-y-6">
          <div>
            <label className="text-sm font-medium text-foreground mb-2 block">Institution Name</label>
            <Input
              value={settings.collegeName}
              onChange={(e) => setSettings({ ...settings, collegeName: e.target.value })}
              className="bg-muted/50 border-border/50"
            />
          </div>

          <div className="flex items-center justify-between py-4 border-b border-border/30">
            <div>
              <p className="font-medium text-foreground">Email Notifications</p>
              <p className="text-sm text-muted-foreground">Receive email alerts for attendance events</p>
            </div>
            <ToggleSwitch
              enabled={settings.emailNotifications}
              onToggle={() => setSettings({ ...settings, emailNotifications: !settings.emailNotifications })}
            />
          </div>

          <div className="flex items-center justify-between py-4 border-b border-border/30">
            <div>
              <p className="font-medium text-foreground">Auto-End Sessions</p>
              <p className="text-sm text-muted-foreground">Automatically end sessions after duration expires</p>
            </div>
            <ToggleSwitch
              enabled={settings.autoEndSessions}
              onToggle={() => setSettings({ ...settings, autoEndSessions: !settings.autoEndSessions })}
            />
          </div>
        </div>
      </div>

      {/* Session Settings */}
      <div className="glass rounded-2xl p-6 border border-border/50">
        <div className="flex items-center gap-2 mb-6">
          <Database className="w-5 h-5 text-primary" />
          <h3 className="text-lg font-bold text-foreground">Session Settings</h3>
        </div>
        
        <div className="grid sm:grid-cols-2 gap-6">
          <div>
            <label className="text-sm font-medium text-foreground mb-2 block">Default Session Duration (minutes)</label>
            <Input
              type="number"
              value={settings.sessionDuration}
              onChange={(e) => setSettings({ ...settings, sessionDuration: parseInt(e.target.value) || 60 })}
              className="bg-muted/50 border-border/50"
            />
          </div>

          <div>
            <label className="text-sm font-medium text-foreground mb-2 block">QR Refresh Interval (seconds)</label>
            <Input
              type="number"
              value={settings.qrRefreshInterval}
              onChange={(e) => setSettings({ ...settings, qrRefreshInterval: parseInt(e.target.value) || 5 })}
              className="bg-muted/50 border-border/50"
            />
          </div>

          <div>
            <label className="text-sm font-medium text-foreground mb-2 block">Minimum Attendance Threshold (%)</label>
            <Input
              type="number"
              value={settings.minAttendanceThreshold}
              onChange={(e) => setSettings({ ...settings, minAttendanceThreshold: parseInt(e.target.value) || 75 })}
              className="bg-muted/50 border-border/50"
            />
          </div>
        </div>
      </div>

      {/* Security Settings */}
      <div className="glass rounded-2xl p-6 border border-border/50">
        <div className="flex items-center gap-2 mb-6">
          <Shield className="w-5 h-5 text-primary" />
          <h3 className="text-lg font-bold text-foreground">Security Settings</h3>
        </div>
        
        <div className="space-y-4">
          <div className="flex items-center justify-between py-4 border-b border-border/30">
            <div>
              <p className="font-medium text-foreground">Face Recognition</p>
              <p className="text-sm text-muted-foreground">Enable AI-powered face verification for attendance</p>
            </div>
            <ToggleSwitch
              enabled={settings.enableFaceRecognition}
              onToggle={() => setSettings({ ...settings, enableFaceRecognition: !settings.enableFaceRecognition })}
            />
          </div>

          <div className="flex items-center justify-between py-4">
            <div>
              <p className="font-medium text-foreground">Anti-Spoofing Protection</p>
              <p className="text-sm text-muted-foreground">Require 3 consecutive frame validation for attendance</p>
            </div>
            <ToggleSwitch
              enabled={settings.antiSpoofing}
              onToggle={() => setSettings({ ...settings, antiSpoofing: !settings.antiSpoofing })}
            />
          </div>
        </div>
      </div>

      {/* Save Button */}
      <Button
        onClick={handleSave}
        disabled={loading}
        className="w-full sm:w-auto bg-gradient-primary hover:opacity-90"
      >
        {loading ? (
          <>
            <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mr-2" />
            Saving...
          </>
        ) : (
          <>
            <Save className="w-4 h-4 mr-2" />
            Save Settings
          </>
        )}
      </Button>
    </div>
  );
};

export default SettingsTab;
