import { Camera } from '@capacitor/camera';
import { Geolocation } from '@capacitor/geolocation';

export type PermissionType = 'camera' | 'microphone' | 'location' | 'photos';

export const requestPermission = async (type: PermissionType): Promise<boolean> => {
  try {
    if (type === 'camera') {
      const status = await Camera.requestPermissions({ permissions: ['camera'] });
      return status.camera === 'granted';
    }
    if (type === 'photos') {
      const status = await Camera.requestPermissions({ permissions: ['photos'] });
      return status.photos === 'granted';
    }
    if (type === 'location') {
      const status = await Geolocation.requestPermissions();
      return status.location === 'granted';
    }
    // Microphone isn't directly exposed by a dedicated Capacitor plugin in some versions,
    // often handled by the browser/system automatically upon MediaStream request.
    return true; 
  } catch (error) {
    console.error(`Error requesting permission: ${type}`, error);
    return false;
  }
};
