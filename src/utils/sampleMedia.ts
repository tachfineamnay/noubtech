import sampleSavPhone from '../assets/images/sample_sav_phone_1797894385971.jpg';
import sampleCarWash from '../assets/images/sample_car_wash_1797894386504.jpg';

export function getSampleProofPhoto(metierName: string): {
  url: string;
  label: string;
  defaultNote: string;
  defaultQuoteDh: number;
} {
  if (metierName === 'Lavage auto & detailing' || metierName === 'Location auto aéroport') {
    return {
      url: sampleCarWash,
      label: 'Photo véhicule à l’entrée (exemple)',
      defaultNote: 'Micro-rayures légères aile arrière droite constatées à l’entrée.',
      defaultQuoteDh: 180,
    };
  }
  return {
    url: sampleSavPhone,
    label: 'Photo appareil déposé (exemple)',
    defaultNote: 'Vitre fissurée coin supérieur gauche, châssis intact, allumage OK.',
    defaultQuoteDh: 850,
  };
}
