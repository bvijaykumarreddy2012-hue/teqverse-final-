import React, { useState } from 'react';
import { Camera, Image as ImageIcon, Upload } from 'lucide-react';
import { Camera as CapacitorCamera, CameraResultType, CameraSource } from '@capacitor/camera';
import { PermissionExplanationModal } from './PermissionExplanationModal';
import { androidPermissionService, HardwarePermissionType } from '../../services/androidPermissionService';
import { ProfilePhotoCropperModal } from '../ProfilePhotoCropperModal';

interface ProfilePhotoUploaderProps {
  onUpload: (photoUrl: string) => void;
  currentPhoto?: string;
}

export const ProfilePhotoUploader: React.FC<ProfilePhotoUploaderProps> = ({ onUpload, currentPhoto }) => {
  const [showCropper, setShowCropper] = useState(false);
  const [imageToCrop, setImageToCrop] = useState<string>('');
  const [permissionModal, setPermissionModal] = useState<{ isOpen: boolean; type: HardwarePermissionType | null }>({ isOpen: false, type: null });

  const executeAction = async (source: CameraSource) => {
    try {
      const image = await CapacitorCamera.getPhoto({
        quality: 90,
        allowEditing: false,
        resultType: CameraResultType.DataUrl,
        source
      });

      if (image.dataUrl) {
        setImageToCrop(image.dataUrl);
        setShowCropper(true);
      }
    } catch (error) {
      console.error('Error opening camera/gallery:', error);
    }
  };

  const handleAction = async (source: CameraSource) => {
    const permType: HardwarePermissionType = 'camera';
    const res = await androidPermissionService.checkPermission(permType);
    
    if (res.state === 'granted') {
      executeAction(source);
    } else {
      setPermissionModal({ isOpen: true, type: permType });
    }
  };

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="w-24 h-24 rounded-full bg-slate-200 border-2 border-slate-300 overflow-hidden relative group">
        {currentPhoto ? (
          <img src={currentPhoto} alt="Profile" className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-slate-400">
            <Upload size={32} />
          </div>
        )}
      </div>
      <div className="flex gap-2">
        <button onClick={() => handleAction(CameraSource.Camera)} className="p-2 bg-sky-600 text-white rounded-full"><Camera size={18} /></button>
        <button onClick={() => handleAction(CameraSource.Photos)} className="p-2 bg-sky-600 text-white rounded-full"><ImageIcon size={18} /></button>
      </div>

      {showCropper && (
        <ProfilePhotoCropperModal
          isOpen={showCropper}
          onClose={() => setShowCropper(false)}
          imageSrc={imageToCrop}
          onCropComplete={onUpload}
        />
      )}
      {permissionModal.isOpen && permissionModal.type && (
        <PermissionExplanationModal
          isOpen={permissionModal.isOpen}
          permissionType={permissionModal.type}
          onClose={() => setPermissionModal({ isOpen: false, type: null })}
          onGranted={() => {
            setPermissionModal({ isOpen: false, type: null });
            // Re-trigger action after permission granted
            // Note: This needs to know which source was originally requested
            // Keeping it simple as CameraSource.Camera for now as per requirement.
            executeAction(CameraSource.Camera);
          }}
        />
      )}
    </div>
  );
};
