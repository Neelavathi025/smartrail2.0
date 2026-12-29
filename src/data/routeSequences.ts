export interface RouteStop {
  code: string;
  name: string;
  city: string;
  distanceFromOriginKm: number;
  minutesFromOrigin: number;
  platform: string;
  /** Schematic SVG coordinates on a 900x260 canvas */
  mapX: number;
  mapY: number;
}

export interface TrainRouteSequence {
  trainNumber: string;
  corridorName: string;
  totalDistanceKm: number;
  totalDurationMinutes: number;
  stops: RouteStop[];
}

export const ROUTE_SEQUENCES: Record<string, TrainRouteSequence> = {
  '12028': {
    trainNumber: '12028',
    corridorName: 'Bengaluru – Chennai Shatabdi Corridor',
    totalDistanceKm: 362,
    totalDurationMinutes: 300,
    stops: [
      { code: 'SBC', name: 'KSR Bengaluru City', city: 'Bengaluru', distanceFromOriginKm: 0, minutesFromOrigin: 0, platform: 'Platform 1', mapX: 80, mapY: 185 },
      { code: 'KJM', name: 'Krishnarajapuram', city: 'KR Puram', distanceFromOriginKm: 14, minutesFromOrigin: 22, platform: 'Platform 2', mapX: 220, mapY: 162 },
      { code: 'JTJ', name: 'Jolarpettai Junction', city: 'Jolarpettai', distanceFromOriginKm: 148, minutesFromOrigin: 120, platform: 'Platform 3', mapX: 435, mapY: 135 },
      { code: 'KPD', name: 'Katpadi Junction', city: 'Vellore', distanceFromOriginKm: 232, minutesFromOrigin: 188, platform: 'Platform 1', mapX: 645, mapY: 108 },
      { code: 'MAS', name: 'Chennai Central', city: 'Chennai', distanceFromOriginKm: 362, minutesFromOrigin: 300, platform: 'Platform 5', mapX: 820, mapY: 75 },
    ],
  },
  '12007': {
    trainNumber: '12007',
    corridorName: 'Chennai – Bengaluru Shatabdi Corridor',
    totalDistanceKm: 362,
    totalDurationMinutes: 290,
    stops: [
      { code: 'MAS', name: 'Chennai Central', city: 'Chennai', distanceFromOriginKm: 0, minutesFromOrigin: 0, platform: 'Platform 4', mapX: 80, mapY: 78 },
      { code: 'KPD', name: 'Katpadi Junction', city: 'Vellore', distanceFromOriginKm: 130, minutesFromOrigin: 98, platform: 'Platform 2', mapX: 305, mapY: 112 },
      { code: 'JTJ', name: 'Jolarpettai Junction', city: 'Jolarpettai', distanceFromOriginKm: 214, minutesFromOrigin: 168, platform: 'Platform 4', mapX: 545, mapY: 145 },
      { code: 'SBC', name: 'KSR Bengaluru City', city: 'Bengaluru', distanceFromOriginKm: 362, minutesFromOrigin: 290, platform: 'Platform 2', mapX: 820, mapY: 184 },
    ],
  },
  '20607': {
    trainNumber: '20607',
    corridorName: 'Chennai – Mysuru Vande Bharat Route',
    totalDistanceKm: 500,
    totalDurationMinutes: 390,
    stops: [
      { code: 'MAS', name: 'Chennai Central', city: 'Chennai', distanceFromOriginKm: 0, minutesFromOrigin: 0, platform: 'Platform 3', mapX: 75, mapY: 80 },
      { code: 'KPD', name: 'Katpadi Junction', city: 'Vellore', distanceFromOriginKm: 130, minutesFromOrigin: 98, platform: 'Platform 1', mapX: 255, mapY: 108 },
      { code: 'SBC', name: 'KSR Bengaluru City', city: 'Bengaluru', distanceFromOriginKm: 362, minutesFromOrigin: 265, platform: 'Platform 7', mapX: 525, mapY: 146 },
      { code: 'MYA', name: 'Mandya', city: 'Mandya', distanceFromOriginKm: 455, minutesFromOrigin: 345, platform: 'Platform 1', mapX: 690, mapY: 168 },
      { code: 'MYS', name: 'Mysuru Junction', city: 'Mysuru', distanceFromOriginKm: 500, minutesFromOrigin: 390, platform: 'Platform 6', mapX: 825, mapY: 188 },
    ],
  },
  '16526': {
    trainNumber: '16526',
    corridorName: 'Bengaluru – Ernakulam Corridor',
    totalDistanceKm: 584,
    totalDurationMinutes: 635,
    stops: [
      { code: 'SBC', name: 'KSR Bengaluru City', city: 'Bengaluru', distanceFromOriginKm: 0, minutesFromOrigin: 0, platform: 'Platform 6', mapX: 80, mapY: 75 },
      { code: 'HSRA', name: 'Hosur', city: 'Hosur', distanceFromOriginKm: 59, minutesFromOrigin: 85, platform: 'Platform 1', mapX: 215, mapY: 98 },
      { code: 'SA', name: 'Salem Junction', city: 'Salem', distanceFromOriginKm: 205, minutesFromOrigin: 245, platform: 'Platform 4', mapX: 385, mapY: 125 },
      { code: 'CBE', name: 'Coimbatore Junction', city: 'Coimbatore', distanceFromOriginKm: 366, minutesFromOrigin: 410, platform: 'Platform 2', mapX: 565, mapY: 152 },
      { code: 'TCR', name: 'Thrissur', city: 'Thrissur', distanceFromOriginKm: 510, minutesFromOrigin: 560, platform: 'Platform 1', mapX: 705, mapY: 170 },
      { code: 'ERS', name: 'Ernakulam Junction', city: 'Kochi', distanceFromOriginKm: 584, minutesFromOrigin: 635, platform: 'Platform 3', mapX: 825, mapY: 188 },
    ],
  },
  '12785': {
    trainNumber: '12785',
    corridorName: 'Hyderabad – Bengaluru Superfast Line',
    totalDistanceKm: 628,
    totalDurationMinutes: 675,
    stops: [
      { code: 'HYB', name: 'Hyderabad Deccan', city: 'Hyderabad', distanceFromOriginKm: 0, minutesFromOrigin: 0, platform: 'Platform 4', mapX: 80, mapY: 76 },
      { code: 'MBNR', name: 'Mahbubnagar', city: 'Mahbubnagar', distanceFromOriginKm: 112, minutesFromOrigin: 135, platform: 'Platform 2', mapX: 260, mapY: 108 },
      { code: 'DHNE', name: 'Dhone Junction', city: 'Dhone', distanceFromOriginKm: 298, minutesFromOrigin: 345, platform: 'Platform 1', mapX: 465, mapY: 138 },
      { code: 'DMM', name: 'Dharmavaram Junction', city: 'Dharmavaram', distanceFromOriginKm: 448, minutesFromOrigin: 500, platform: 'Platform 3', mapX: 650, mapY: 162 },
      { code: 'SBC', name: 'KSR Bengaluru City', city: 'Bengaluru', distanceFromOriginKm: 628, minutesFromOrigin: 675, platform: 'Platform 8', mapX: 820, mapY: 188 },
    ],
  },
  '12951': {
    trainNumber: '12951',
    corridorName: 'Mumbai – New Delhi Rajdhani Trunk Line',
    totalDistanceKm: 1384,
    totalDurationMinutes: 932,
    stops: [
      { code: 'CSMT', name: 'Mumbai CSMT', city: 'Mumbai', distanceFromOriginKm: 0, minutesFromOrigin: 0, platform: 'Platform 16', mapX: 80, mapY: 188 },
      { code: 'ST', name: 'Surat', city: 'Surat', distanceFromOriginKm: 263, minutesFromOrigin: 175, platform: 'Platform 1', mapX: 255, mapY: 158 },
      { code: 'BRC', name: 'Vadodara Junction', city: 'Vadodara', distanceFromOriginKm: 392, minutesFromOrigin: 258, platform: 'Platform 2', mapX: 445, mapY: 132 },
      { code: 'KOTA', name: 'Kota Junction', city: 'Kota', distanceFromOriginKm: 920, minutesFromOrigin: 615, platform: 'Platform 1', mapX: 645, mapY: 104 },
      { code: 'NDLS', name: 'New Delhi', city: 'New Delhi', distanceFromOriginKm: 1384, minutesFromOrigin: 932, platform: 'Platform 3', mapX: 820, mapY: 75 },
    ],
  },
  '12124': {
    trainNumber: '12124',
    corridorName: 'Deccan Queen Western Ghats Route',
    totalDistanceKm: 192,
    totalDurationMinutes: 190,
    stops: [
      { code: 'PUNE', name: 'Pune Junction', city: 'Pune', distanceFromOriginKm: 0, minutesFromOrigin: 0, platform: 'Platform 3', mapX: 85, mapY: 175 },
      { code: 'LNL', name: 'Lonavala', city: 'Lonavala', distanceFromOriginKm: 64, minutesFromOrigin: 62, platform: 'Platform 2', mapX: 315, mapY: 136 },
      { code: 'KJT', name: 'Karjat Junction', city: 'Karjat', distanceFromOriginKm: 92, minutesFromOrigin: 98, platform: 'Platform 1', mapX: 525, mapY: 122 },
      { code: 'DR', name: 'Dadar Central', city: 'Mumbai Dadar', distanceFromOriginKm: 183, minutesFromOrigin: 172, platform: 'Platform 6', mapX: 705, mapY: 100 },
      { code: 'CSMT', name: 'Mumbai CSMT', city: 'Mumbai', distanceFromOriginKm: 192, minutesFromOrigin: 190, platform: 'Platform 8', mapX: 820, mapY: 88 },
    ],
  },
  '12627': {
    trainNumber: '12627',
    corridorName: 'Bengaluru – New Delhi Grand Trunk',
    totalDistanceKm: 2404,
    totalDurationMinutes: 2260,
    stops: [
      { code: 'SBC', name: 'KSR Bengaluru City', city: 'Bengaluru', distanceFromOriginKm: 0, minutesFromOrigin: 0, platform: 'Platform 1', mapX: 75, mapY: 190 },
      { code: 'GTL', name: 'Guntakal Junction', city: 'Guntakal', distanceFromOriginKm: 282, minutesFromOrigin: 320, platform: 'Platform 3', mapX: 220, mapY: 162 },
      { code: 'SC', name: 'Secunderabad Junction', city: 'Hyderabad', distanceFromOriginKm: 682, minutesFromOrigin: 690, platform: 'Platform 2', mapX: 390, mapY: 138 },
      { code: 'NGP', name: 'Nagpur Junction', city: 'Nagpur', distanceFromOriginKm: 1280, minutesFromOrigin: 1265, platform: 'Platform 1', mapX: 550, mapY: 118 },
      { code: 'BPL', name: 'Bhopal Junction', city: 'Bhopal', distanceFromOriginKm: 1678, minutesFromOrigin: 1620, platform: 'Platform 2', mapX: 690, mapY: 96 },
      { code: 'NDLS', name: 'New Delhi', city: 'New Delhi', distanceFromOriginKm: 2404, minutesFromOrigin: 2260, platform: 'Platform 6', mapX: 825, mapY: 74 },
    ],
  },
  '12841': {
    trainNumber: '12841',
    corridorName: 'Coromandel East Coast Main Line',
    totalDistanceKm: 1659,
    totalDurationMinutes: 1540,
    stops: [
      { code: 'HWH', name: 'Howrah Junction', city: 'Kolkata', distanceFromOriginKm: 0, minutesFromOrigin: 0, platform: 'Platform 21', mapX: 80, mapY: 76 },
      { code: 'BBS', name: 'Bhubaneswar', city: 'Bhubaneswar', distanceFromOriginKm: 437, minutesFromOrigin: 395, platform: 'Platform 1', mapX: 270, mapY: 108 },
      { code: 'VSKP', name: 'Visakhapatnam Junction', city: 'Visakhapatnam', distanceFromOriginKm: 880, minutesFromOrigin: 790, platform: 'Platform 3', mapX: 465, mapY: 138 },
      { code: 'BZA', name: 'Vijayawada Junction', city: 'Vijayawada', distanceFromOriginKm: 1228, minutesFromOrigin: 1125, platform: 'Platform 6', mapX: 655, mapY: 165 },
      { code: 'MAS', name: 'Chennai Central', city: 'Chennai', distanceFromOriginKm: 1659, minutesFromOrigin: 1540, platform: 'Platform 9', mapX: 820, mapY: 188 },
    ],
  },
  '12614': {
    trainNumber: '12614',
    corridorName: 'Mysuru – Bengaluru Express Line',
    totalDistanceKm: 139,
    totalDurationMinutes: 140,
    stops: [
      { code: 'MYS', name: 'Mysuru Junction', city: 'Mysuru', distanceFromOriginKm: 0, minutesFromOrigin: 0, platform: 'Platform 2', mapX: 90, mapY: 170 },
      { code: 'MYA', name: 'Mandya', city: 'Mandya', distanceFromOriginKm: 45, minutesFromOrigin: 42, platform: 'Platform 1', mapX: 335, mapY: 144 },
      { code: 'KGI', name: 'Kengeri', city: 'Kengeri', distanceFromOriginKm: 126, minutesFromOrigin: 118, platform: 'Platform 2', mapX: 615, mapY: 114 },
      { code: 'SBC', name: 'KSR Bengaluru City', city: 'Bengaluru', distanceFromOriginKm: 139, minutesFromOrigin: 140, platform: 'Platform 7', mapX: 810, mapY: 96 },
    ],
  },
  '12608': {
    trainNumber: '12608',
    corridorName: 'Lalbagh Bengaluru – Chennai Express',
    totalDistanceKm: 362,
    totalDurationMinutes: 355,
    stops: [
      { code: 'SBC', name: 'KSR Bengaluru City', city: 'Bengaluru', distanceFromOriginKm: 0, minutesFromOrigin: 0, platform: 'Platform 4', mapX: 80, mapY: 182 },
      { code: 'BWT', name: 'Bangarapet Junction', city: 'Bangarapet', distanceFromOriginKm: 70, minutesFromOrigin: 72, platform: 'Platform 1', mapX: 280, mapY: 152 },
      { code: 'JTJ', name: 'Jolarpettai Junction', city: 'Jolarpettai', distanceFromOriginKm: 148, minutesFromOrigin: 148, platform: 'Platform 2', mapX: 475, mapY: 128 },
      { code: 'KPD', name: 'Katpadi Junction', city: 'Vellore', distanceFromOriginKm: 232, minutesFromOrigin: 224, platform: 'Platform 1', mapX: 660, mapY: 102 },
      { code: 'MAS', name: 'Chennai Central', city: 'Chennai', distanceFromOriginKm: 362, minutesFromOrigin: 355, platform: 'Platform 6', mapX: 820, mapY: 78 },
    ],
  },
  '12302': {
    trainNumber: '12302',
    corridorName: 'New Delhi – Howrah Rajdhani Corridor',
    totalDistanceKm: 1451,
    totalDurationMinutes: 1025,
    stops: [
      { code: 'NDLS', name: 'New Delhi', city: 'New Delhi', distanceFromOriginKm: 0, minutesFromOrigin: 0, platform: 'Platform 12', mapX: 80, mapY: 78 },
      { code: 'CNB', name: 'Kanpur Central', city: 'Kanpur', distanceFromOriginKm: 440, minutesFromOrigin: 290, platform: 'Platform 1', mapX: 265, mapY: 108 },
      { code: 'PRYJ', name: 'Prayagraj Junction', city: 'Prayagraj', distanceFromOriginKm: 634, minutesFromOrigin: 425, platform: 'Platform 2', mapX: 465, mapY: 136 },
      { code: 'DDU', name: 'Pt DD Upadhyaya Jn', city: 'Mughalsarai', distanceFromOriginKm: 786, minutesFromOrigin: 545, platform: 'Platform 4', mapX: 645, mapY: 162 },
      { code: 'HWH', name: 'Howrah Junction', city: 'Kolkata', distanceFromOriginKm: 1451, minutesFromOrigin: 1025, platform: 'Platform 9', mapX: 820, mapY: 186 },
    ],
  },
  '16022': {
    trainNumber: '16022',
    corridorName: 'Kaveri Mysuru – Chennai Express',
    totalDistanceKm: 500,
    totalDurationMinutes: 585,
    stops: [
      { code: 'MYS', name: 'Mysuru Junction', city: 'Mysuru', distanceFromOriginKm: 0, minutesFromOrigin: 0, platform: 'Platform 1', mapX: 75, mapY: 185 },
      { code: 'MYA', name: 'Mandya', city: 'Mandya', distanceFromOriginKm: 45, minutesFromOrigin: 52, platform: 'Platform 2', mapX: 225, mapY: 164 },
      { code: 'SBC', name: 'KSR Bengaluru City', city: 'Bengaluru', distanceFromOriginKm: 139, minutesFromOrigin: 175, platform: 'Platform 5', mapX: 430, mapY: 138 },
      { code: 'JTJ', name: 'Jolarpettai Junction', city: 'Jolarpettai', distanceFromOriginKm: 287, minutesFromOrigin: 360, platform: 'Platform 3', mapX: 615, mapY: 112 },
      { code: 'KPD', name: 'Katpadi Junction', city: 'Vellore', distanceFromOriginKm: 371, minutesFromOrigin: 448, platform: 'Platform 1', mapX: 725, mapY: 94 },
      { code: 'MAS', name: 'Chennai Central', city: 'Chennai', distanceFromOriginKm: 500, minutesFromOrigin: 585, platform: 'Platform 7', mapX: 825, mapY: 78 },
    ],
  },
  '12786': {
    trainNumber: '12786',
    corridorName: 'Bengaluru – Hyderabad Kacheguda SF',
    totalDistanceKm: 628,
    totalDurationMinutes: 680,
    stops: [
      { code: 'SBC', name: 'KSR Bengaluru City', city: 'Bengaluru', distanceFromOriginKm: 0, minutesFromOrigin: 0, platform: 'Platform 8', mapX: 80, mapY: 188 },
      { code: 'DMM', name: 'Dharmavaram Junction', city: 'Dharmavaram', distanceFromOriginKm: 180, minutesFromOrigin: 185, platform: 'Platform 2', mapX: 270, mapY: 158 },
      { code: 'DHNE', name: 'Dhone Junction', city: 'Dhone', distanceFromOriginKm: 330, minutesFromOrigin: 345, platform: 'Platform 1', mapX: 465, mapY: 130 },
      { code: 'MBNR', name: 'Mahbubnagar', city: 'Mahbubnagar', distanceFromOriginKm: 516, minutesFromOrigin: 545, platform: 'Platform 1', mapX: 655, mapY: 102 },
      { code: 'HYB', name: 'Hyderabad Deccan', city: 'Hyderabad', distanceFromOriginKm: 628, minutesFromOrigin: 680, platform: 'Platform 3', mapX: 820, mapY: 76 },
    ],
  },
  '12628': {
    trainNumber: '12628',
    corridorName: 'New Delhi – Yesvantpur Karnataka SF',
    totalDistanceKm: 2398,
    totalDurationMinutes: 2380,
    stops: [
      { code: 'NDLS', name: 'New Delhi', city: 'New Delhi', distanceFromOriginKm: 0, minutesFromOrigin: 0, platform: 'Platform 5', mapX: 75, mapY: 74 },
      { code: 'BPL', name: 'Bhopal Junction', city: 'Bhopal', distanceFromOriginKm: 705, minutesFromOrigin: 650, platform: 'Platform 1', mapX: 245, mapY: 102 },
      { code: 'NGP', name: 'Nagpur Junction', city: 'Nagpur', distanceFromOriginKm: 1094, minutesFromOrigin: 1030, platform: 'Platform 2', mapX: 430, mapY: 128 },
      { code: 'SC', name: 'Secunderabad Junction', city: 'Hyderabad', distanceFromOriginKm: 1690, minutesFromOrigin: 1620, platform: 'Platform 4', mapX: 615, mapY: 156 },
      { code: 'GTL', name: 'Guntakal Junction', city: 'Guntakal', distanceFromOriginKm: 2116, minutesFromOrigin: 2050, platform: 'Platform 3', mapX: 730, mapY: 174 },
      { code: 'YPR', name: 'Yesvantpur Junction', city: 'Bengaluru', distanceFromOriginKm: 2398, minutesFromOrigin: 2380, platform: 'Platform 6', mapX: 825, mapY: 188 },
    ],
  },
  '12123': {
    trainNumber: '12123',
    corridorName: 'Deccan Queen Mumbai – Pune Corridor',
    totalDistanceKm: 192,
    totalDurationMinutes: 195,
    stops: [
      { code: 'CSMT', name: 'Mumbai CSMT', city: 'Mumbai', distanceFromOriginKm: 0, minutesFromOrigin: 0, platform: 'Platform 8', mapX: 80, mapY: 88 },
      { code: 'DR', name: 'Dadar Central', city: 'Mumbai Dadar', distanceFromOriginKm: 9, minutesFromOrigin: 18, platform: 'Platform 5', mapX: 240, mapY: 106 },
      { code: 'KJT', name: 'Karjat Junction', city: 'Karjat', distanceFromOriginKm: 100, minutesFromOrigin: 102, platform: 'Platform 2', mapX: 455, mapY: 132 },
      { code: 'LNL', name: 'Lonavala', city: 'Lonavala', distanceFromOriginKm: 128, minutesFromOrigin: 136, platform: 'Platform 1', mapX: 645, mapY: 156 },
      { code: 'PUNE', name: 'Pune Junction', city: 'Pune', distanceFromOriginKm: 192, minutesFromOrigin: 195, platform: 'Platform 3', mapX: 820, mapY: 178 },
    ],
  },
  '12842': {
    trainNumber: '12842',
    corridorName: 'Chennai – Howrah Coromandel Line',
    totalDistanceKm: 1659,
    totalDurationMinutes: 1535,
    stops: [
      { code: 'MAS', name: 'Chennai Central', city: 'Chennai', distanceFromOriginKm: 0, minutesFromOrigin: 0, platform: 'Platform 8', mapX: 80, mapY: 188 },
      { code: 'BZA', name: 'Vijayawada Junction', city: 'Vijayawada', distanceFromOriginKm: 431, minutesFromOrigin: 405, platform: 'Platform 5', mapX: 265, mapY: 162 },
      { code: 'VSKP', name: 'Visakhapatnam Junction', city: 'Visakhapatnam', distanceFromOriginKm: 779, minutesFromOrigin: 735, platform: 'Platform 2', mapX: 465, mapY: 134 },
      { code: 'BBS', name: 'Bhubaneswar', city: 'Bhubaneswar', distanceFromOriginKm: 1222, minutesFromOrigin: 1125, platform: 'Platform 3', mapX: 655, mapY: 106 },
      { code: 'HWH', name: 'Howrah Junction', city: 'Kolkata', distanceFromOriginKm: 1659, minutesFromOrigin: 1535, platform: 'Platform 18', mapX: 820, mapY: 78 },
    ],
  },
  '12214': {
    trainNumber: '12214',
    corridorName: 'Yesvantpur – Howrah Duronto Line',
    totalDistanceKm: 1945,
    totalDurationMinutes: 1610,
    stops: [
      { code: 'YPR', name: 'Yesvantpur Junction', city: 'Bengaluru', distanceFromOriginKm: 0, minutesFromOrigin: 0, platform: 'Platform 1', mapX: 80, mapY: 188 },
      { code: 'BZA', name: 'Vijayawada Junction', city: 'Vijayawada', distanceFromOriginKm: 678, minutesFromOrigin: 560, platform: 'Platform 6', mapX: 285, mapY: 158 },
      { code: 'VSKP', name: 'Visakhapatnam Junction', city: 'Visakhapatnam', distanceFromOriginKm: 1026, minutesFromOrigin: 855, platform: 'Platform 4', mapX: 495, mapY: 132 },
      { code: 'BBS', name: 'Bhubaneswar', city: 'Bhubaneswar', distanceFromOriginKm: 1469, minutesFromOrigin: 1220, platform: 'Platform 2', mapX: 675, mapY: 104 },
      { code: 'HWH', name: 'Howrah Junction', city: 'Kolkata', distanceFromOriginKm: 1945, minutesFromOrigin: 1610, platform: 'Platform 22', mapX: 820, mapY: 78 },
    ],
  },
  '12695': {
    trainNumber: '12695',
    corridorName: 'Chennai – Ernakulam Mail Corridor',
    totalDistanceKm: 696,
    totalDurationMinutes: 710,
    stops: [
      { code: 'MAS', name: 'Chennai Central', city: 'Chennai', distanceFromOriginKm: 0, minutesFromOrigin: 0, platform: 'Platform 6', mapX: 80, mapY: 76 },
      { code: 'KPD', name: 'Katpadi Junction', city: 'Vellore', distanceFromOriginKm: 130, minutesFromOrigin: 122, platform: 'Platform 1', mapX: 265, mapY: 106 },
      { code: 'SA', name: 'Salem Junction', city: 'Salem', distanceFromOriginKm: 334, minutesFromOrigin: 325, platform: 'Platform 3', mapX: 455, mapY: 134 },
      { code: 'CBE', name: 'Coimbatore Junction', city: 'Coimbatore', distanceFromOriginKm: 495, minutesFromOrigin: 498, platform: 'Platform 2', mapX: 645, mapY: 162 },
      { code: 'ERS', name: 'Ernakulam Junction', city: 'Kochi', distanceFromOriginKm: 696, minutesFromOrigin: 710, platform: 'Platform 4', mapX: 820, mapY: 186 },
    ],
  },
  '11014': {
    trainNumber: '11014',
    corridorName: 'Bengaluru – Mumbai Udyan Line',
    totalDistanceKm: 1136,
    totalDurationMinutes: 1315,
    stops: [
      { code: 'SBC', name: 'KSR Bengaluru City', city: 'Bengaluru', distanceFromOriginKm: 0, minutesFromOrigin: 0, platform: 'Platform 3', mapX: 80, mapY: 188 },
      { code: 'DMM', name: 'Dharmavaram Junction', city: 'Dharmavaram', distanceFromOriginKm: 180, minutesFromOrigin: 215, platform: 'Platform 1', mapX: 255, mapY: 160 },
      { code: 'GTL', name: 'Guntakal Junction', city: 'Guntakal', distanceFromOriginKm: 282, minutesFromOrigin: 345, platform: 'Platform 4', mapX: 430, mapY: 136 },
      { code: 'PUNE', name: 'Pune Junction', city: 'Pune', distanceFromOriginKm: 944, minutesFromOrigin: 1090, platform: 'Platform 2', mapX: 645, mapY: 104 },
      { code: 'CSMT', name: 'Mumbai CSMT', city: 'Mumbai', distanceFromOriginKm: 1136, minutesFromOrigin: 1315, platform: 'Platform 14', mapX: 820, mapY: 78 },
    ],
  },
  '12613': {
    trainNumber: '12613',
    corridorName: 'Wodeyar Bengaluru – Mysuru Express',
    totalDistanceKm: 139,
    totalDurationMinutes: 140,
    stops: [
      { code: 'SBC', name: 'KSR Bengaluru City', city: 'Bengaluru', distanceFromOriginKm: 0, minutesFromOrigin: 0, platform: 'Platform 7', mapX: 90, mapY: 96 },
      { code: 'KGI', name: 'Kengeri', city: 'Kengeri', distanceFromOriginKm: 13, minutesFromOrigin: 22, platform: 'Platform 1', mapX: 285, mapY: 118 },
      { code: 'MYA', name: 'Mandya', city: 'Mandya', distanceFromOriginKm: 94, minutesFromOrigin: 96, platform: 'Platform 2', mapX: 575, mapY: 148 },
      { code: 'MYS', name: 'Mysuru Junction', city: 'Mysuru', distanceFromOriginKm: 139, minutesFromOrigin: 140, platform: 'Platform 3', mapX: 810, mapY: 174 },
    ],
  },
  '12621': {
    trainNumber: '12621',
    corridorName: 'Chennai – New Delhi Tamil Nadu SF',
    totalDistanceKm: 2182,
    totalDurationMinutes: 1955,
    stops: [
      { code: 'MAS', name: 'Chennai Central', city: 'Chennai', distanceFromOriginKm: 0, minutesFromOrigin: 0, platform: 'Platform 10', mapX: 75, mapY: 188 },
      { code: 'BZA', name: 'Vijayawada Junction', city: 'Vijayawada', distanceFromOriginKm: 431, minutesFromOrigin: 385, platform: 'Platform 1', mapX: 255, mapY: 158 },
      { code: 'NGP', name: 'Nagpur Junction', city: 'Nagpur', distanceFromOriginKm: 1094, minutesFromOrigin: 990, platform: 'Platform 3', mapX: 455, mapY: 132 },
      { code: 'BPL', name: 'Bhopal Junction', city: 'Bhopal', distanceFromOriginKm: 1483, minutesFromOrigin: 1340, platform: 'Platform 2', mapX: 645, mapY: 104 },
      { code: 'NDLS', name: 'New Delhi', city: 'New Delhi', distanceFromOriginKm: 2182, minutesFromOrigin: 1955, platform: 'Platform 7', mapX: 825, mapY: 76 },
    ],
  },
};

export function getRouteSequenceForTrain(trainNumber: string): TrainRouteSequence | null {
  return ROUTE_SEQUENCES[trainNumber.toUpperCase()] || null;
}
