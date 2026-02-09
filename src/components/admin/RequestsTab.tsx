import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Users, Check, X, Eye, Mail, GraduationCap, Calendar, Building, User } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { dbListen, dbUpdate, dbSet, dbGet, uploadFile } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { sendAdminNotificationEmail } from '@/lib/emailjs';
import { BRANCH_OPTIONS, getBranchName } from '@/lib/sharedConstants';

interface Request {
  id: string;
  name: string;
  email: string;
  rollNumber: string;
  branch: string;
  year: string;
  parentEmail: string;
  adminEmail: string;
  photoURL?: string;
  photoData?: string;
  faceDescriptor?: number[];
  status: string;
  createdAt: number;
}

const RequestsTab: React.FC = () => {
  const { user, userData } = useAuth();
  const [requests, setRequests] = useState<Request[]>([]);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [selectedRequest, setSelectedRequest] = useState<Request | null>(null);

  useEffect(() => {
    const unsubscribe = dbListen(`registration_requests`, (data) => {
      if (data) {
        const requestsList = Object.entries(data)
          .map(([id, request]: [string, any]) => ({ id, ...request }))
          .filter((r) => r.adminEmail === userData?.email && r.status === 'pending')
          .sort((a, b) => b.createdAt - a.createdAt);
        setRequests(requestsList);
      } else {
        setRequests([]);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [userData]);

  const handleApprove = async (request: Request) => {
    setProcessingId(request.id);
    try {
      // Create student account
      const studentData = {
        uid: request.id,
        name: request.name,
        email: request.email,
        rollNumber: request.rollNumber,
        branch: request.branch,
        year: request.year,
        parentEmail: request.parentEmail,
        adminEmail: request.adminEmail,
        photoURL: request.photoURL || '',
        faceDescriptor: request.faceDescriptor || [],
        status: 'approved',
        createdAt: request.createdAt,
        approvedAt: Date.now()
      };

      await dbSet(`students/${request.id}`, studentData);
      
      // Store face embedding if available
      if (request.faceDescriptor && request.faceDescriptor.length > 0) {
        await dbSet(`face_embeddings/${request.id}`, {
          embedding: request.faceDescriptor,
          metadata: {
            studentId: request.id,
            studentName: request.name,
            rollNumber: request.rollNumber
          },
          updatedAt: Date.now()
        });
      }

      // Update request status
      await dbUpdate(`registration_requests/${request.id}`, {
        status: 'approved',
        processedAt: Date.now(),
        processedBy: user?.uid
      });

      toast.success(`${request.name} has been approved!`);
    } catch (error) {
      console.error('Approval error:', error);
      toast.error('Failed to approve request');
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (request: Request) => {
    setProcessingId(request.id);
    try {
      await dbUpdate(`registration_requests/${request.id}`, {
        status: 'rejected',
        processedAt: Date.now(),
        processedBy: user?.uid
      });

      toast.success(`${request.name}'s request has been rejected`);
    } catch (error) {
      console.error('Rejection error:', error);
      toast.error('Failed to reject request');
    } finally {
      setProcessingId(null);
    }
  };

  // Use centralized branch names from shared constants
  const getBranchDisplayName = (branchId: string): string => {
    return getBranchName(branchId);
  };

  return (
    <div className="space-y-6">
      <div className="glass rounded-2xl p-6 border border-border/50">
        <div className="mb-6">
          <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
            <Users className="w-6 h-6 text-primary" />
            Student Registration Requests
          </h2>
          <p className="text-muted-foreground text-sm mt-1">
            Review and approve student enrollment requests with TensorFlow AI verification
          </p>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 border-3 border-primary/30 border-t-primary rounded-full animate-spin" />
          </div>
        ) : requests.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            <Users className="w-16 h-16 mx-auto mb-4 opacity-50" />
            <p className="text-lg font-medium">No pending requests</p>
            <p className="text-sm">New registration requests will appear here</p>
          </div>
        ) : (
          <div className="space-y-4">
            {requests.map((request) => (
              <motion.div
                key={request.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-muted/30 rounded-xl p-5 border border-border/30 hover:border-primary/30 transition-all"
              >
                <div className="flex flex-col lg:flex-row lg:items-center gap-4">
                  {/* Photo */}
                  <div className="flex-shrink-0">
                    {request.photoURL || request.photoData ? (
                      <img
                        src={request.photoURL || request.photoData}
                        alt={request.name}
                        className="w-20 h-20 rounded-xl object-cover border-2 border-primary/30"
                      />
                    ) : (
                      <div className="w-20 h-20 rounded-xl bg-muted flex items-center justify-center">
                        <User className="w-8 h-8 text-muted-foreground" />
                      </div>
                    )}
                  </div>

                  {/* Info */}
                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <div className="flex items-center gap-2">
                      <User className="w-4 h-4 text-muted-foreground" />
                      <span className="text-foreground font-medium">{request.name}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Mail className="w-4 h-4 text-muted-foreground" />
                      <span className="text-muted-foreground text-sm">{request.email}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <GraduationCap className="w-4 h-4 text-muted-foreground" />
                      <span className="text-muted-foreground text-sm">{request.rollNumber}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Building className="w-4 h-4 text-muted-foreground" />
                      <span className="text-muted-foreground text-sm">{getBranchDisplayName(request.branch)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-muted-foreground" />
                      <span className="text-muted-foreground text-sm">{request.year}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">
                        {new Date(request.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setSelectedRequest(request)}
                      className="text-primary hover:bg-primary/10"
                    >
                      <Eye className="w-4 h-4" />
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => handleApprove(request)}
                      disabled={processingId === request.id}
                      className="bg-success hover:bg-success/90 text-white"
                    >
                      {processingId === request.id ? (
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      ) : (
                        <Check className="w-4 h-4" />
                      )}
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => handleReject(request)}
                      disabled={processingId === request.id}
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </div>

      {/* Detail Modal */}
      <AnimatePresence>
        {selectedRequest && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4"
            onClick={() => setSelectedRequest(null)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-card rounded-2xl p-6 max-w-lg w-full max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="text-center mb-6">
                {selectedRequest.photoURL || selectedRequest.photoData ? (
                  <img
                    src={selectedRequest.photoURL || selectedRequest.photoData}
                    alt={selectedRequest.name}
                    className="w-32 h-32 rounded-2xl object-cover mx-auto border-4 border-primary/30"
                  />
                ) : (
                  <div className="w-32 h-32 rounded-2xl bg-muted flex items-center justify-center mx-auto">
                    <User className="w-16 h-16 text-muted-foreground" />
                  </div>
                )}
                <h3 className="text-xl font-bold text-foreground mt-4">{selectedRequest.name}</h3>
                <p className="text-muted-foreground">{selectedRequest.email}</p>
              </div>

              <div className="space-y-3">
                <div className="flex justify-between py-2 border-b border-border/50">
                  <span className="text-muted-foreground">Roll Number</span>
                  <span className="text-foreground font-medium">{selectedRequest.rollNumber}</span>
                </div>
                <div className="flex justify-between py-2 border-b border-border/50">
                  <span className="text-muted-foreground">Branch</span>
                  <span className="text-foreground font-medium">{getBranchDisplayName(selectedRequest.branch)}</span>
                </div>
                <div className="flex justify-between py-2 border-b border-border/50">
                  <span className="text-muted-foreground">Year</span>
                  <span className="text-foreground font-medium">{selectedRequest.year}</span>
                </div>
                <div className="flex justify-between py-2 border-b border-border/50">
                  <span className="text-muted-foreground">Parent Email</span>
                  <span className="text-foreground font-medium">{selectedRequest.parentEmail}</span>
                </div>
                <div className="flex justify-between py-2">
                  <span className="text-muted-foreground">Applied On</span>
                  <span className="text-foreground font-medium">
                    {new Date(selectedRequest.createdAt).toLocaleDateString()}
                  </span>
                </div>
              </div>

              <div className="flex gap-3 mt-6">
                <Button
                  className="flex-1 bg-success hover:bg-success/90"
                  onClick={() => {
                    handleApprove(selectedRequest);
                    setSelectedRequest(null);
                  }}
                >
                  <Check className="w-4 h-4 mr-2" />
                  Approve
                </Button>
                <Button
                  variant="destructive"
                  className="flex-1"
                  onClick={() => {
                    handleReject(selectedRequest);
                    setSelectedRequest(null);
                  }}
                >
                  <X className="w-4 h-4 mr-2" />
                  Reject
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default RequestsTab;
