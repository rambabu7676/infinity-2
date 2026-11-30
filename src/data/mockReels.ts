import { ReelItem } from '../types';

export const INITIAL_REELS: ReelItem[] = [];


export interface SoundTrack {
  id: string;
  title: string;
  artist: string;
  duration: string;
  plays: string;
}

export const SOUND_TRACKS: SoundTrack[] = [
  { id: 't1', title: 'Electric Bass Waves 2026', artist: 'Baburam Official', duration: '0:30', plays: '142K' },
  { id: 't2', title: 'Desi Street Beat', artist: 'Flavors of India', duration: '0:45', plays: '98K' },
  { id: 't3', title: 'Infinity Anthem 2026', artist: 'Infinity Team', duration: '0:35', plays: '210K' },
  { id: 't4', title: 'Mountain Air 432Hz', artist: 'Himalayan Calm', duration: '0:40', plays: '67K' },
  { id: 't5', title: 'Lo-Fi Sunset Chill', artist: 'Chillhop Beats', duration: '0:30', plays: '89K' },
  { id: 't6', title: 'Hardstyle Bass Boosted Workout Pump', artist: 'Iron Gym Beats', duration: '0:25', plays: '115K' },
];
