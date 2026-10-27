import React, { useState, useRef } from 'react';
import { Camera, Image as ImageIcon, Upload } from 'lucide-react';
import { Camera as CapacitorCamera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';
import { PermissionExplanationModal } from './PermissionExplanationModal';
import { androidPermissionService, HardwarePermissionType } from '../../services/androidPermissionService';
import { ProfilePhotoCropperModal } from '../ProfilePhotoCropperModal';

interface ProfilePhotoUploaderProps {
  onUpload: (photoUrl: string) => void;
  currentPhoto?: string;
}

export const ProfilePhotoUploader: React.FC<ProfilePhotoUploaderProps> = ({ onUpload, currentPhoto }) => {
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const [showCropper, setShowCropper] = useState(false);
  const [imageToCrop, setImageToCrop] = useState<string>('');
  const [permissionModal, setPermissionModal] = useState<{ isOpen: boolean; type: HardwarePermissionType | null }>({ isOpen: false, type: null });
  const [selectedSource, setSelectedSource] = useState<CameraSource>(CameraSource.Camera);

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setImageToCrop(reader.result as string);
      setShowCropper(true);
    };
    reader.readAsDataURL(file);
  };

  const executeAction = async (source: CameraSource) => {
    try {
      if (!Capacitor.isNativePlatform()) {
        if (source === CameraSource.Camera) {
          cameraInputRef.current?.click();
        } else {
          galleryInputRef.current?.click();
        }
        return;
      }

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
      // Fallback to web file inputs if plugin fails
      if (source === CameraSource.Camera) {
        cameraInputRef.current?.click();
      } else {
        galleryInputRef.current?.click();
      }
    }
  };

  const handleAction = async (source: CameraSource) => {
    setSelectedSource(source);

    // On web, direct file/camera inputs are instant and bypass WebRTC permission errors
    if (!Capacitor.isNativePlatform()) {
      if (source === CameraSource.Camera) {
        cameraInputRef.current?.click();
      } else {
        galleryInputRef.current?.click();
      }
      return;
    }

    if (source === CameraSource.Photos) {
      executeAction(source);
      return;
    }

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
      <input
        type="file"
        ref={cameraInputRef}
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFileInput}
      />
      <input
        type="file"
        ref={galleryInputRef}
        accept="image/*"
        className="hidden"
        onChange={handleFileInput}
      />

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
        <button
          type="button"
          onClick={() => handleAction(CameraSource.Camera)}
          title="Take photo with camera"
          className="p-2 bg-sky-600 hover:bg-sky-500 text-white rounded-full shadow-md active:scale-95 transition-all"
        >
          <Camera size={18} />
        </button>
        <button
          type="button"
          onClick={() => handleAction(CameraSource.Photos)}
          title="Upload photo from gallery"
          className="p-2 bg-slate-700 hover:bg-slate-600 text-sky-400 rounded-full shadow-md active:scale-95 transition-all"
        >
          <ImageIcon size={18} />
        </button>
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
            executeAction(selectedSource);
          }}
          onFileFallback={(dataUrl) => {
            setPermissionModal({ isOpen: false, type: null });
            setImageToCrop(dataUrl);
            setShowCropper(true);
          }}
        />
      )}
    </div>
  );
};
