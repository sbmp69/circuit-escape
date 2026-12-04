import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

class HapticService {
  public light(): void {
    Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
  }

  public heavy(): void {
    Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => {});
  }

  public success(): void {
    Haptics.notification({ type: NotificationType.Success }).catch(() => {});
  }
}

export const haptics = new HapticService();
