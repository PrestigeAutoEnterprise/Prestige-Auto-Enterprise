'use strict';

const fleetFields = {
  year: ['Model year', 'number', 1900, 2100],
  make: ['Make'],
  model: ['Model'],
  trim: ['Trim'],
  type: ['Vehicle category', ['Sedan', 'SUV', 'Pickup', 'Minivan', 'Coupe', 'Convertible', 'Other']],
  seats: ['Seats', 'number', 1, 30],
  doors: ['Doors', 'number', 1, 10],
  transmission: ['Transmission', ['Automatic', 'Manual']],
  fuel: ['Fuel', ['Gasoline', 'Diesel', 'Hybrid', 'Electric', 'Other']],
  drivetrain: ['Drivetrain', ['FWD', 'RWD', 'AWD', '4WD']],
  color: ['Exterior color'],
  mileage: ['Odometer (miles)', 'number', 0, 2000000],
  location: ['Pickup location'],
  availableFrom: ['Available from', 'date'],
  features: ['Features', 'textarea'],
  requirements: ['Rental requirements', 'textarea']
};

function createVehicleFields() {
  const root = document.querySelector('#vehicle-specs');
  for (const [key, [label, type, min, max]] of Object.entries(fleetFields)) {
    const wrapper = document.createElement('label');
    const field = document.createElement(Array.isArray(type) ? 'select' : type === 'textarea' ? type : 'input');
    field.name = key;
    if (Array.isArray(type)) field.append(new Option('Select', ''), ...type.map(value => new Option(value)));
    if (field.tagName === 'INPUT') field.type = type || 'text';
    if (type === 'number') {
      field.min = min;
      field.max = max;
    }
    if (type === 'textarea' || !type) field.maxLength = type === 'textarea' ? 1200 : 100;
    wrapper.append(label, field);
    root.append(wrapper);
  }
}

function readVehicleFields(values) {
  return Object.fromEntries(Object.keys(fleetFields).map(key => [key, values.get(key).trim()]).filter(([, value]) => value !== ''));
}

const specificationFleet = [
  { year: '2017', make: 'Toyota', model: 'Corolla', color: 'White', type: 'Sedan', rate: '60' },
  { year: '2010', make: 'Toyota', model: 'Corolla', color: 'Red', type: 'Sedan', rate: '60' },
  { year: '2013', make: 'Honda', model: 'CR-V', color: 'Gray', type: 'SUV', rate: '70' },
  { year: '2014', make: 'Toyota', model: 'Camry', color: 'Gray', type: 'Sedan', rate: '60' },
  { year: '2013', make: 'Toyota', model: 'Corolla', color: 'Dark Gray', type: 'Sedan', rate: '60' },
  { year: '2012', make: 'Toyota', model: 'Camry', color: 'Red', type: 'Sedan', rate: '60' }
];

function setupFleetPresets() {
  const select = document.querySelector('#fleet-preset');
  const form = select.form;
  const label = car => [car.year, car.make, car.model, '·', car.color].join(' ');
  select.append(...specificationFleet.map((car, index) => new Option(label(car), index)));
  select.onchange = () => {
    if (select.value === '' || form.elements.id.value) return;
    const car = specificationFleet[Number(select.value)];
    for (const [key, value] of Object.entries(car)) form.elements.namedItem(key).value = value;
    form.elements.namedItem('name').value = label(car);
    form.elements.published.checked = false;
  };
}
