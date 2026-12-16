/*
 * Built-in vehicle spec library.
 * Each model lists the years it covers, its engines, and its trims.
 * Data is from manufacturer specs for the US market and is meant as a
 * starting point: the app always lets staff correct a field before posting.
 * Add more models by copying an entry. Engine keys are local to the model.
 */
(function (root) {
  const E = (label, o) => Object.assign({ label }, o);

  const SPECS = [
    // ---------------- HONDA ----------------
    {
      make: 'Honda', model: 'Accord', aliases: ['accord'], years: [2023, 2025],
      body: 'Sedan', doors: 4, seats: 5,
      engines: {
        t15: E('1.5L Turbo I4', { cyl: 4, disp: 1.5, hp: 192, fuel: 'Gasoline', power: 'Gas', trans: 'CVT automatic', tags: ['1.5', 'turbo', 'i4', '4cyl', 'gas'] }),
        hyb: E('2.0L I4 Hybrid', { cyl: 4, disp: 2.0, hp: 204, fuel: 'Gasoline/Electric Hybrid', power: 'Hybrid', trans: 'eCVT automatic', tags: ['2.0', 'hybrid', 'i4', '4cyl'] })
      },
      trims: [
        { name: 'LX', engines: ['t15'], drive: 'FWD', interior: 'Cloth', features: ['Apple CarPlay / Android Auto', 'Honda Sensing safety suite', 'Backup camera', 'Adaptive cruise control'] },
        { name: 'EX', engines: ['t15'], drive: 'FWD', interior: 'Cloth', features: ['Power moonroof', 'Heated front seats', 'Blind spot monitoring', 'Apple CarPlay / Android Auto', 'Honda Sensing safety suite'] },
        { name: 'Sport Hybrid', engines: ['hyb'], drive: 'FWD', interior: 'Cloth', features: ['19" alloy wheels', '12.3" touchscreen', 'Wireless CarPlay / Android Auto', 'Heated front seats', 'Blind spot monitoring'] },
        { name: 'EX-L Hybrid', engines: ['hyb'], drive: 'FWD', interior: 'Leather', features: ['Leather seats', 'Heated front seats', 'Power moonroof', 'Wireless phone charger', 'Memory driver seat'] },
        { name: 'Sport-L Hybrid', engines: ['hyb'], drive: 'FWD', interior: 'Leather', features: ['Leather seats', '19" alloy wheels', 'Heated front seats', 'Wireless phone charger', 'Power moonroof'] },
        { name: 'Touring Hybrid', engines: ['hyb'], drive: 'FWD', interior: 'Leather', features: ['Leather seats', 'Ventilated front seats', 'Heated rear seats', 'Head-up display', 'Google built-in', 'Bose premium audio'] }
      ]
    },
    {
      make: 'Honda', model: 'Accord', aliases: ['accord'], years: [2018, 2022],
      body: 'Sedan', doors: 4, seats: 5,
      engines: {
        t15: E('1.5L Turbo I4', { cyl: 4, disp: 1.5, hp: 192, fuel: 'Gasoline', power: 'Gas', trans: 'CVT automatic', tags: ['1.5', 'turbo', 'i4', '4cyl', 'gas'] }),
        t20: E('2.0L Turbo I4', { cyl: 4, disp: 2.0, hp: 252, fuel: 'Gasoline', power: 'Gas', trans: '10-speed automatic', tags: ['2.0', '2.0t', 'turbo', 'i4', '4cyl', 'gas'] }),
        hyb: E('2.0L I4 Hybrid', { cyl: 4, disp: 2.0, hp: 212, fuel: 'Gasoline/Electric Hybrid', power: 'Hybrid', trans: 'eCVT automatic', tags: ['2.0', 'hybrid', 'i4', '4cyl'] })
      },
      trims: [
        { name: 'LX', engines: ['t15'], drive: 'FWD', interior: 'Cloth', features: ['Apple CarPlay / Android Auto', 'Honda Sensing safety suite', 'Backup camera'] },
        { name: 'Sport', engines: ['t15', 't20'], drive: 'FWD', interior: 'Cloth/Leather-trimmed', features: ['19" alloy wheels', 'Rear spoiler', 'Paddle shifters', 'Honda Sensing safety suite'] },
        { name: 'EX', engines: ['t15'], drive: 'FWD', interior: 'Cloth', features: ['Power moonroof', 'Heated front seats', 'Remote start', 'Blind spot monitoring'] },
        { name: 'EX-L', engines: ['t15', 't20'], drive: 'FWD', interior: 'Leather', features: ['Leather seats', 'Heated front seats', 'Power moonroof', 'Memory driver seat'] },
        { name: 'Touring', engines: ['t20', 't15'], drive: 'FWD', interior: 'Leather', features: ['Leather seats', 'Ventilated front seats', 'Head-up display', 'Navigation', 'Adaptive dampers'] },
        { name: 'Hybrid', engines: ['hyb'], drive: 'FWD', interior: 'Cloth', features: ['Honda Sensing safety suite', 'Apple CarPlay / Android Auto'] },
        { name: 'EX Hybrid', engines: ['hyb'], drive: 'FWD', interior: 'Cloth', features: ['Power moonroof', 'Heated front seats', 'Blind spot monitoring'] },
        { name: 'EX-L Hybrid', engines: ['hyb'], drive: 'FWD', interior: 'Leather', features: ['Leather seats', 'Heated front seats', 'Power moonroof'] },
        { name: 'Touring Hybrid', engines: ['hyb'], drive: 'FWD', interior: 'Leather', features: ['Leather seats', 'Ventilated front seats', 'Head-up display', 'Navigation'] }
      ]
    },
    {
      make: 'Honda', model: 'Accord', aliases: ['accord'], years: [2013, 2017],
      body: 'Sedan', doors: 4, seats: 5,
      engines: {
        i24: E('2.4L I4', { cyl: 4, disp: 2.4, hp: 185, fuel: 'Gasoline', power: 'Gas', trans: 'CVT automatic', tags: ['2.4', 'i4', '4cyl', 'gas'] }),
        v6: E('3.5L V6', { cyl: 6, disp: 3.5, hp: 278, fuel: 'Gasoline', power: 'Gas', trans: '6-speed automatic', tags: ['3.5', 'v6', '6cyl', 'gas'] })
      },
      trims: [
        { name: 'LX', engines: ['i24'], drive: 'FWD', interior: 'Cloth', features: ['Backup camera', 'Bluetooth'] },
        { name: 'Sport', engines: ['i24'], drive: 'FWD', interior: 'Cloth', features: ['18" alloy wheels', 'Paddle shifters', 'Rear spoiler'] },
        { name: 'EX', engines: ['i24'], drive: 'FWD', interior: 'Cloth', features: ['Power moonroof', 'LaneWatch camera', 'Push-button start'] },
        { name: 'EX-L', engines: ['i24'], drive: 'FWD', interior: 'Leather', features: ['Leather seats', 'Heated front seats', 'Power moonroof'] },
        { name: 'EX-L V6', engines: ['v6'], drive: 'FWD', interior: 'Leather', features: ['Leather seats', 'Heated front seats', 'Power moonroof', 'V6 power'] },
        { name: 'Touring', engines: ['v6'], drive: 'FWD', interior: 'Leather', features: ['Leather seats', 'Navigation', 'Adaptive cruise control', 'LED headlights'] }
      ]
    },
    {
      make: 'Honda', model: 'CR-V', aliases: ['crv', 'cr-v', 'cr v'], years: [2023, 2025],
      body: 'SUV', doors: 4, seats: 5,
      engines: {
        t15: E('1.5L Turbo I4', { cyl: 4, disp: 1.5, hp: 190, fuel: 'Gasoline', power: 'Gas', trans: 'CVT automatic', tags: ['1.5', 'turbo', 'i4', '4cyl', 'gas'] }),
        hyb: E('2.0L I4 Hybrid', { cyl: 4, disp: 2.0, hp: 204, fuel: 'Gasoline/Electric Hybrid', power: 'Hybrid', trans: 'eCVT automatic', tags: ['2.0', 'hybrid', 'i4', '4cyl'] })
      },
      trims: [
        { name: 'LX', engines: ['t15'], drive: 'FWD or AWD', interior: 'Cloth', features: ['Honda Sensing safety suite', 'Apple CarPlay / Android Auto', 'Adaptive cruise control'] },
        { name: 'EX', engines: ['t15'], drive: 'FWD or AWD', interior: 'Cloth', features: ['Power moonroof', 'Heated front seats', 'Blind spot monitoring', 'Wireless CarPlay / Android Auto'] },
        { name: 'EX-L', engines: ['t15'], drive: 'FWD or AWD', interior: 'Leather', features: ['Leather seats', 'Power liftgate', 'Heated front seats', 'Wireless phone charger'] },
        { name: 'Sport Hybrid', engines: ['hyb'], drive: 'FWD or AWD', interior: 'Cloth', features: ['Hybrid efficiency', 'Heated front seats', 'Power moonroof', 'Power liftgate'] },
        { name: 'Sport-L Hybrid', engines: ['hyb'], drive: 'FWD or AWD', interior: 'Leather', features: ['Leather seats', 'Hands-free power liftgate', 'Wireless phone charger'] },
        { name: 'Sport Touring Hybrid', engines: ['hyb'], drive: 'AWD', interior: 'Leather', features: ['Leather seats', 'Bose premium audio', 'Google built-in', 'Heated steering wheel', 'Heated rear seats'] }
      ]
    },
    {
      make: 'Honda', model: 'Civic', aliases: ['civic'], years: [2022, 2025],
      body: 'Sedan', doors: 4, seats: 5,
      engines: {
        n20: E('2.0L I4', { cyl: 4, disp: 2.0, hp: 158, fuel: 'Gasoline', power: 'Gas', trans: 'CVT automatic', tags: ['2.0', 'i4', '4cyl', 'gas'] }),
        t15: E('1.5L Turbo I4', { cyl: 4, disp: 1.5, hp: 180, fuel: 'Gasoline', power: 'Gas', trans: 'CVT automatic', tags: ['1.5', 'turbo', 'i4', '4cyl', 'gas'] }),
        si: E('1.5L Turbo I4 (Si)', { cyl: 4, disp: 1.5, hp: 200, fuel: 'Gasoline', power: 'Gas', trans: '6-speed manual', tags: ['1.5', 'turbo', 'si', 'manual'] }),
        tr: E('2.0L Turbo I4 (Type R)', { cyl: 4, disp: 2.0, hp: 315, fuel: 'Gasoline', power: 'Gas', trans: '6-speed manual', tags: ['2.0', 'turbo', 'type r', 'manual'] })
      },
      trims: [
        { name: 'LX', engines: ['n20'], drive: 'FWD', interior: 'Cloth', features: ['Honda Sensing safety suite', 'Apple CarPlay / Android Auto', 'Backup camera'] },
        { name: 'Sport', engines: ['n20'], drive: 'FWD', interior: 'Cloth', features: ['18" alloy wheels', 'Paddle shifters', 'Remote start', 'Sport pedals'] },
        { name: 'EX', engines: ['t15'], drive: 'FWD', interior: 'Cloth', features: ['Power moonroof', 'Heated front seats', 'Blind spot monitoring', 'Dual-zone climate'] },
        { name: 'Touring', engines: ['t15'], drive: 'FWD', interior: 'Leather', features: ['Leather seats', 'Bose premium audio', 'Navigation', 'Wireless phone charger'] },
        { name: 'Si', engines: ['si'], drive: 'FWD', interior: 'Cloth (sport seats)', features: ['Limited-slip differential', 'Sport suspension', 'Power moonroof', 'Bose premium audio'] },
        { name: 'Type R', engines: ['tr'], drive: 'FWD', interior: 'Suede-effect sport seats', features: ['Brembo brakes', 'Limited-slip differential', 'Adaptive dampers', 'Rear wing'] }
      ]
    },
    // ---------------- TOYOTA ----------------
    {
      make: 'Toyota', model: 'Camry', aliases: ['camry'], years: [2018, 2024],
      body: 'Sedan', doors: 4, seats: 5,
      engines: {
        i25: E('2.5L I4', { cyl: 4, disp: 2.5, hp: 203, fuel: 'Gasoline', power: 'Gas', trans: '8-speed automatic', tags: ['2.5', 'i4', '4cyl', 'gas'] }),
        v6: E('3.5L V6', { cyl: 6, disp: 3.5, hp: 301, fuel: 'Gasoline', power: 'Gas', trans: '8-speed automatic', tags: ['3.5', 'v6', '6cyl', 'gas'] }),
        hyb: E('2.5L I4 Hybrid', { cyl: 4, disp: 2.5, hp: 208, fuel: 'Gasoline/Electric Hybrid', power: 'Hybrid', trans: 'eCVT automatic', tags: ['2.5', 'hybrid', 'i4', '4cyl'] })
      },
      trims: [
        { name: 'LE', engines: ['i25'], drive: 'FWD (AWD avail. 2020+)', interior: 'Fabric', features: ['Toyota Safety Sense', 'Apple CarPlay / Android Auto', 'Backup camera'] },
        { name: 'SE', engines: ['i25'], drive: 'FWD (AWD avail. 2020+)', interior: 'SofTex/fabric', features: ['Sport-tuned suspension', 'Paddle shifters', 'Toyota Safety Sense'] },
        { name: 'XLE', engines: ['i25', 'v6'], drive: 'FWD', interior: 'Leather', features: ['Leather seats', 'Heated front seats', 'Power moonroof', 'Blind spot monitoring'] },
        { name: 'XSE', engines: ['i25', 'v6'], drive: 'FWD', interior: 'Leather', features: ['Leather sport seats', 'Heated front seats', 'Panoramic roof (avail.)', '19" alloy wheels'] },
        { name: 'TRD', engines: ['v6'], drive: 'FWD', interior: 'SofTex/fabric', features: ['TRD-tuned suspension', 'Cat-back exhaust', 'Aero kit', '19" matte black wheels'] },
        { name: 'LE Hybrid', engines: ['hyb'], drive: 'FWD', interior: 'Fabric', features: ['Hybrid efficiency', 'Toyota Safety Sense', 'Apple CarPlay / Android Auto'] },
        { name: 'SE Hybrid', engines: ['hyb'], drive: 'FWD', interior: 'SofTex/fabric', features: ['Hybrid efficiency', 'Sport-tuned suspension', 'Toyota Safety Sense'] },
        { name: 'XLE Hybrid', engines: ['hyb'], drive: 'FWD', interior: 'Leather', features: ['Leather seats', 'Heated front seats', 'Power moonroof'] },
        { name: 'XSE Hybrid', engines: ['hyb'], drive: 'FWD', interior: 'Leather', features: ['Leather sport seats', 'Heated front seats', '18" alloy wheels'] }
      ]
    },
    {
      make: 'Toyota', model: 'RAV4', aliases: ['rav4', 'rav 4', 'rav-4'], years: [2019, 2025],
      body: 'SUV', doors: 4, seats: 5,
      engines: {
        i25: E('2.5L I4', { cyl: 4, disp: 2.5, hp: 203, fuel: 'Gasoline', power: 'Gas', trans: '8-speed automatic', tags: ['2.5', 'i4', '4cyl', 'gas'] }),
        hyb: E('2.5L I4 Hybrid', { cyl: 4, disp: 2.5, hp: 219, fuel: 'Gasoline/Electric Hybrid', power: 'Hybrid', trans: 'eCVT automatic', tags: ['2.5', 'hybrid', 'i4', '4cyl'] }),
        phev: E('2.5L I4 Plug-in Hybrid', { cyl: 4, disp: 2.5, hp: 302, fuel: 'Plug-in Hybrid', power: 'Plug-in Hybrid', trans: 'eCVT automatic', tags: ['2.5', 'prime', 'plug-in', 'phev', 'hybrid'] })
      },
      trims: [
        { name: 'LE', engines: ['i25'], drive: 'FWD or AWD', interior: 'Fabric', features: ['Toyota Safety Sense 2.0', 'Apple CarPlay / Android Auto', 'Backup camera'] },
        { name: 'XLE', engines: ['i25'], drive: 'FWD or AWD', interior: 'Fabric', features: ['Power moonroof', 'Blind spot monitoring', 'Dual-zone climate', 'Smart key'] },
        { name: 'XLE Premium', engines: ['i25'], drive: 'FWD or AWD', interior: 'SofTex synthetic leather', features: ['Heated front seats', 'Power liftgate', 'Power moonroof', '19" alloy wheels'] },
        { name: 'Adventure', engines: ['i25'], drive: 'AWD', interior: 'SofTex synthetic leather', features: ['Torque-vectoring AWD', 'Off-road styling', 'Heated front seats', 'Roof rails'] },
        { name: 'TRD Off-Road', engines: ['i25'], drive: 'AWD', interior: 'SofTex synthetic leather', features: ['TRD-tuned off-road suspension', 'All-terrain tires', 'Torque-vectoring AWD'] },
        { name: 'Limited', engines: ['i25'], drive: 'FWD or AWD', interior: 'SofTex synthetic leather', features: ['Ventilated front seats', 'Navigation', 'JBL audio (avail.)', 'Power liftgate'] },
        { name: 'LE Hybrid', engines: ['hyb'], drive: 'AWD', interior: 'Fabric', features: ['Hybrid efficiency', 'Electronic on-demand AWD', 'Toyota Safety Sense 2.0'] },
        { name: 'XLE Hybrid', engines: ['hyb'], drive: 'AWD', interior: 'Fabric', features: ['Hybrid efficiency', 'Power moonroof', 'Blind spot monitoring'] },
        { name: 'XLE Premium Hybrid', engines: ['hyb'], drive: 'AWD', interior: 'SofTex synthetic leather', features: ['Heated front seats', 'Power liftgate', 'Power moonroof'] },
        { name: 'SE Hybrid', engines: ['hyb'], drive: 'AWD', interior: 'SofTex synthetic leather', features: ['Sport-tuned suspension', 'Heated front seats', 'Power liftgate'] },
        { name: 'XSE Hybrid', engines: ['hyb'], drive: 'AWD', interior: 'SofTex synthetic leather', features: ['Sport styling', 'Heated front seats', 'Wireless phone charger'] },
        { name: 'Woodland Hybrid', engines: ['hyb'], drive: 'AWD', interior: 'SofTex synthetic leather', features: ['All-terrain tires', 'Roof rails', 'Heated front seats'] },
        { name: 'Limited Hybrid', engines: ['hyb'], drive: 'AWD', interior: 'SofTex synthetic leather', features: ['Ventilated front seats', 'Navigation', 'Power liftgate'] },
        { name: 'Prime SE', engines: ['phev'], drive: 'AWD', interior: 'SofTex synthetic leather', features: ['Plug-in hybrid (about 42 mi electric range)', 'Heated front seats', 'Power liftgate'] },
        { name: 'Prime XSE', engines: ['phev'], drive: 'AWD', interior: 'SofTex synthetic leather', features: ['Plug-in hybrid (about 42 mi electric range)', 'Heated & ventilated front seats', 'Wireless phone charger'] }
      ]
    },
    {
      make: 'Toyota', model: 'Corolla', aliases: ['corolla'], years: [2020, 2025],
      body: 'Sedan', doors: 4, seats: 5,
      engines: {
        i18: E('1.8L I4', { cyl: 4, disp: 1.8, hp: 139, fuel: 'Gasoline', power: 'Gas', trans: 'CVT automatic', tags: ['1.8', 'i4', '4cyl', 'gas'] }),
        i20: E('2.0L I4', { cyl: 4, disp: 2.0, hp: 169, fuel: 'Gasoline', power: 'Gas', trans: 'CVT automatic', tags: ['2.0', 'i4', '4cyl', 'gas'] }),
        hyb: E('1.8L I4 Hybrid', { cyl: 4, disp: 1.8, hp: 121, fuel: 'Gasoline/Electric Hybrid', power: 'Hybrid', trans: 'eCVT automatic', tags: ['1.8', 'hybrid', 'i4', '4cyl'] })
      },
      trims: [
        { name: 'LE', engines: ['i18'], drive: 'FWD', interior: 'Fabric', features: ['Toyota Safety Sense', 'Apple CarPlay / Android Auto', 'Backup camera'] },
        { name: 'SE', engines: ['i20'], drive: 'FWD', interior: 'Fabric (sport seats)', features: ['18" alloy wheels', 'Paddle shifters', 'Sport styling'] },
        { name: 'XSE', engines: ['i20'], drive: 'FWD', interior: 'SofTex synthetic leather', features: ['Heated front seats', 'Power driver seat', 'Blind spot monitoring'] },
        { name: 'XLE', engines: ['i18'], drive: 'FWD', interior: 'SofTex synthetic leather', features: ['Heated front seats', 'Power moonroof', 'Blind spot monitoring'] },
        { name: 'LE Hybrid', engines: ['hyb'], drive: 'FWD (AWD avail. 2023+)', interior: 'Fabric', features: ['Hybrid efficiency', 'Toyota Safety Sense'] },
        { name: 'SE Hybrid', engines: ['hyb'], drive: 'FWD (AWD avail.)', interior: 'Fabric (sport seats)', features: ['Hybrid efficiency', '18" alloy wheels'] }
      ]
    },
    {
      make: 'Toyota', model: 'Tacoma', aliases: ['tacoma'], years: [2016, 2023],
      body: 'Pickup Truck', doors: 4, seats: 5,
      engines: {
        i27: E('2.7L I4', { cyl: 4, disp: 2.7, hp: 159, fuel: 'Gasoline', power: 'Gas', trans: '6-speed automatic', tags: ['2.7', 'i4', '4cyl', 'gas'] }),
        v6: E('3.5L V6', { cyl: 6, disp: 3.5, hp: 278, fuel: 'Gasoline', power: 'Gas', trans: '6-speed automatic (6MT avail.)', tags: ['3.5', 'v6', '6cyl', 'gas'] })
      },
      trims: [
        { name: 'SR', engines: ['i27', 'v6'], drive: '4x2 or 4x4', interior: 'Fabric', features: ['Toyota Safety Sense', 'Backup camera'] },
        { name: 'SR5', engines: ['i27', 'v6'], drive: '4x2 or 4x4', interior: 'Fabric', features: ['Smart key', 'Fog lights', 'Toyota Safety Sense'] },
        { name: 'TRD Sport', engines: ['v6'], drive: '4x2 or 4x4', interior: 'Fabric', features: ['Sport-tuned suspension', 'Hood scoop', 'Wireless phone charger'] },
        { name: 'TRD Off-Road', engines: ['v6'], drive: '4x4', interior: 'Fabric', features: ['Locking rear differential', 'Crawl Control', 'Multi-terrain select', 'Bilstein shocks'] },
        { name: 'Limited', engines: ['v6'], drive: '4x2 or 4x4', interior: 'Leather', features: ['Leather seats', 'Heated front seats', 'JBL audio', 'Power moonroof'] },
        { name: 'TRD Pro', engines: ['v6'], drive: '4x4', interior: 'Leather', features: ['FOX shocks', 'Locking rear differential', 'Skid plate', 'Heated front seats'] }
      ]
    },
    // ---------------- FORD ----------------
    {
      make: 'Ford', model: 'F-150', aliases: ['f150', 'f-150', 'f 150'], years: [2021, 2023],
      body: 'Pickup Truck', doors: 4, seats: 6,
      engines: {
        v633: E('3.3L V6', { cyl: 6, disp: 3.3, hp: 290, fuel: 'Gasoline', power: 'Gas', trans: '10-speed automatic', tags: ['3.3', 'v6', '6cyl', 'gas'] }),
        eb27: E('2.7L EcoBoost V6', { cyl: 6, disp: 2.7, hp: 325, fuel: 'Gasoline', power: 'Gas', trans: '10-speed automatic', tags: ['2.7', 'ecoboost', 'turbo', 'v6', '6cyl'] }),
        v8: E('5.0L V8', { cyl: 8, disp: 5.0, hp: 400, fuel: 'Gasoline', power: 'Gas', trans: '10-speed automatic', tags: ['5.0', 'v8', '8cyl', 'coyote', 'gas'] }),
        eb35: E('3.5L EcoBoost V6', { cyl: 6, disp: 3.5, hp: 400, fuel: 'Gasoline', power: 'Gas', trans: '10-speed automatic', tags: ['3.5', 'ecoboost', 'turbo', 'v6', '6cyl'] }),
        pb: E('3.5L PowerBoost Hybrid V6', { cyl: 6, disp: 3.5, hp: 430, fuel: 'Gasoline/Electric Hybrid', power: 'Hybrid', trans: '10-speed automatic', tags: ['3.5', 'powerboost', 'hybrid', 'v6'] }),
        rap: E('3.5L High-Output EcoBoost V6', { cyl: 6, disp: 3.5, hp: 450, fuel: 'Gasoline', power: 'Gas', trans: '10-speed automatic', tags: ['3.5', 'raptor', 'ecoboost', 'v6'] })
      },
      trims: [
        { name: 'XL', engines: ['v633', 'eb27', 'v8', 'eb35', 'pb'], drive: '4x2 or 4x4', interior: 'Vinyl/cloth', features: ['Pre-collision assist', 'Backup camera', 'Trailer sway control'] },
        { name: 'XLT', engines: ['eb27', 'v633', 'v8', 'eb35', 'pb'], drive: '4x2 or 4x4', interior: 'Cloth', features: ['SYNC 4 with CarPlay / Android Auto', 'Power windows & locks', 'Pro Power Onboard (avail.)', 'Chrome bumpers'] },
        { name: 'Lariat', engines: ['v8', 'eb27', 'eb35', 'pb'], drive: '4x2 or 4x4', interior: 'Leather', features: ['Leather seats', 'Heated & ventilated front seats', 'B&O audio', '12" touchscreen'] },
        { name: 'King Ranch', engines: ['eb35', 'v8', 'pb'], drive: '4x4', interior: 'Premium leather', features: ['Premium leather', 'Heated & ventilated seats', 'Heated rear seats', 'Twin-panel moonroof'] },
        { name: 'Platinum', engines: ['eb35', 'v8', 'pb'], drive: '4x4', interior: 'Premium leather', features: ['Max Recline seats (avail.)', 'Massaging seats (avail.)', 'Twin-panel moonroof', 'B&O Unleashed audio'] },
        { name: 'Limited', engines: ['pb'], drive: '4x4', interior: 'Premium leather', features: ['Massaging seats', 'BlueCruise hands-free driving (avail.)', 'Twin-panel moonroof'] },
        { name: 'Tremor', engines: ['eb35'], drive: '4x4', interior: 'Cloth/leather', features: ['Off-road suspension', 'Locking rear differential', 'Trail Control'] },
        { name: 'Raptor', engines: ['rap'], drive: '4x4', interior: 'Leather/cloth', features: ['FOX Live Valve shocks', '35" all-terrain tires', 'Locking differentials'] }
      ]
    },
    // ---------------- CHEVROLET ----------------
    {
      make: 'Chevrolet', model: 'Silverado 1500', aliases: ['silverado', 'silverado 1500', '1500'], years: [2022, 2024],
      body: 'Pickup Truck', doors: 4, seats: 6,
      engines: {
        t27: E('2.7L TurboMax I4', { cyl: 4, disp: 2.7, hp: 310, fuel: 'Gasoline', power: 'Gas', trans: '8-speed automatic', tags: ['2.7', 'turbo', 'turbomax', 'i4', '4cyl'] }),
        v853: E('5.3L V8', { cyl: 8, disp: 5.3, hp: 355, fuel: 'Gasoline', power: 'Gas', trans: '10-speed automatic', tags: ['5.3', 'v8', '8cyl', 'gas'] }),
        v862: E('6.2L V8', { cyl: 8, disp: 6.2, hp: 420, fuel: 'Gasoline', power: 'Gas', trans: '10-speed automatic', tags: ['6.2', 'v8', '8cyl', 'gas'] }),
        dsl: E('3.0L Duramax Turbo-Diesel I6', { cyl: 6, disp: 3.0, hp: 305, fuel: 'Diesel', power: 'Diesel', trans: '10-speed automatic', tags: ['3.0', 'duramax', 'diesel', 'i6', '6cyl'] })
      },
      trims: [
        { name: 'WT', engines: ['t27', 'v853'], drive: '4x2 or 4x4', interior: 'Vinyl/cloth', features: ['Apple CarPlay / Android Auto', 'Backup camera', 'Trailering package (avail.)'] },
        { name: 'Custom', engines: ['t27', 'v853', 'dsl'], drive: '4x2 or 4x4', interior: 'Cloth', features: ['20" wheels', 'Body-color bumpers', 'Apple CarPlay / Android Auto'] },
        { name: 'Custom Trail Boss', engines: ['t27', 'v853', 'dsl'], drive: '4x4', interior: 'Cloth', features: ['2" factory lift', 'Off-road suspension', 'Locking rear differential'] },
        { name: 'LT', engines: ['t27', 'v853', 'dsl'], drive: '4x2 or 4x4', interior: 'Cloth', features: ['13.4" touchscreen', 'Google built-in', 'Dual-zone climate'] },
        { name: 'RST', engines: ['t27', 'v853', 'v862', 'dsl'], drive: '4x2 or 4x4', interior: 'Cloth', features: ['Sport styling', '22" wheels (avail.)', '13.4" touchscreen'] },
        { name: 'LT Trail Boss', engines: ['v853', 'v862', 'dsl'], drive: '4x4', interior: 'Cloth', features: ['2" factory lift', 'Locking rear differential', 'Off-road suspension'] },
        { name: 'LTZ', engines: ['v853', 'v862', 'dsl'], drive: '4x2 or 4x4', interior: 'Leather', features: ['Leather seats', 'Heated & ventilated front seats', 'Bose audio', 'Heated steering wheel'] },
        { name: 'High Country', engines: ['v862', 'v853', 'dsl'], drive: '4x4', interior: 'Premium leather', features: ['Premium leather', 'Super Cruise (avail.)', 'Power sunroof', 'Multi-Flex tailgate'] },
        { name: 'ZR2', engines: ['v862'], drive: '4x4', interior: 'Leather', features: ['Multimatic DSSV dampers', 'Front & rear locking differentials', '33" mud-terrain tires'] }
      ]
    },
    {
      make: 'Chevrolet', model: 'Equinox', aliases: ['equinox'], years: [2018, 2024],
      body: 'SUV', doors: 4, seats: 5,
      engines: {
        t15: E('1.5L Turbo I4', { cyl: 4, disp: 1.5, hp: 170, fuel: 'Gasoline', power: 'Gas', trans: '6-speed automatic', tags: ['1.5', 'turbo', 'i4', '4cyl', 'gas'] }),
        t20: E('2.0L Turbo I4', { cyl: 4, disp: 2.0, hp: 252, fuel: 'Gasoline', power: 'Gas', trans: '9-speed automatic', tags: ['2.0', 'turbo', 'i4', '4cyl', 'gas'] })
      },
      trims: [
        { name: 'LS', engines: ['t15'], drive: 'FWD or AWD', interior: 'Cloth', features: ['Apple CarPlay / Android Auto', 'Backup camera', 'Wi-Fi hotspot'] },
        { name: 'LT', engines: ['t15', 't20'], drive: 'FWD or AWD', interior: 'Cloth', features: ['Remote start', 'Heated front seats (avail.)', 'Power driver seat'] },
        { name: 'RS', engines: ['t15'], drive: 'FWD or AWD', interior: 'Cloth/leatherette', features: ['Black sport styling', '19" black wheels', 'Heated front seats'] },
        { name: 'Premier', engines: ['t15', 't20'], drive: 'FWD or AWD', interior: 'Leather', features: ['Leather seats', 'Heated front seats', 'Power liftgate', 'LED headlights'] }
      ]
    },
    // ---------------- HYUNDAI ----------------
    {
      make: 'Hyundai', model: 'Elantra', aliases: ['elantra'], years: [2021, 2023],
      body: 'Sedan', doors: 4, seats: 5,
      engines: {
        i20: E('2.0L I4', { cyl: 4, disp: 2.0, hp: 147, fuel: 'Gasoline', power: 'Gas', trans: 'IVT automatic', tags: ['2.0', 'i4', '4cyl', 'gas'] }),
        nl: E('1.6L Turbo I4', { cyl: 4, disp: 1.6, hp: 201, fuel: 'Gasoline', power: 'Gas', trans: '7-speed dual-clutch', tags: ['1.6', 'turbo', 'n line', 'i4'] }),
        hyb: E('1.6L I4 Hybrid', { cyl: 4, disp: 1.6, hp: 139, fuel: 'Gasoline/Electric Hybrid', power: 'Hybrid', trans: '6-speed dual-clutch', tags: ['1.6', 'hybrid', 'i4'] }),
        n: E('2.0L Turbo I4 (N)', { cyl: 4, disp: 2.0, hp: 276, fuel: 'Gasoline', power: 'Gas', trans: '6-speed manual or 8-speed DCT', tags: ['2.0', 'turbo', 'elantra n'] })
      },
      trims: [
        { name: 'SE', engines: ['i20'], drive: 'FWD', interior: 'Cloth', features: ['Wireless CarPlay / Android Auto', 'Forward collision avoidance', 'Lane keeping assist'] },
        { name: 'SEL', engines: ['i20'], drive: 'FWD', interior: 'Cloth', features: ['Blind spot monitoring', 'Dual-zone climate', 'Smart key'] },
        { name: 'Limited', engines: ['i20'], drive: 'FWD', interior: 'Leather', features: ['Leather seats', 'Heated front seats', 'Power moonroof', 'Bose audio', 'Navigation'] },
        { name: 'N Line', engines: ['nl'], drive: 'FWD', interior: 'Cloth/leather sport seats', features: ['Sport suspension', 'Power moonroof', '18" alloy wheels'] },
        { name: 'Hybrid Blue', engines: ['hyb'], drive: 'FWD', interior: 'Cloth', features: ['Hybrid efficiency (about 50+ mpg)', 'Wireless CarPlay / Android Auto'] },
        { name: 'Limited Hybrid', engines: ['hyb'], drive: 'FWD', interior: 'Leather', features: ['Leather seats', 'Heated front seats', 'Bose audio', 'Navigation'] },
        { name: 'N', engines: ['n'], drive: 'FWD', interior: 'Sport cloth/leather', features: ['Electronic limited-slip differential', 'Adaptive suspension', 'Launch control'] }
      ]
    },
    // ---------------- NISSAN ----------------
    {
      make: 'Nissan', model: 'Altima', aliases: ['altima'], years: [2019, 2024],
      body: 'Sedan', doors: 4, seats: 5,
      engines: {
        i25: E('2.5L I4', { cyl: 4, disp: 2.5, hp: 188, fuel: 'Gasoline', power: 'Gas', trans: 'CVT automatic', tags: ['2.5', 'i4', '4cyl', 'gas'] }),
        vc: E('2.0L VC-Turbo I4', { cyl: 4, disp: 2.0, hp: 248, fuel: 'Gasoline', power: 'Gas', trans: 'CVT automatic', tags: ['2.0', 'turbo', 'vc-turbo', 'i4'] })
      },
      trims: [
        { name: 'S', engines: ['i25'], drive: 'FWD', interior: 'Cloth', features: ['Apple CarPlay / Android Auto', 'Automatic emergency braking'] },
        { name: 'SV', engines: ['i25'], drive: 'FWD or AWD', interior: 'Cloth', features: ['ProPILOT Assist', 'Remote start', 'Heated front seats (avail.)'] },
        { name: 'SR', engines: ['i25', 'vc'], drive: 'FWD or AWD', interior: 'Cloth (sport)', features: ['Sport suspension', 'Paddle shifters', '19" alloy wheels'] },
        { name: 'SL', engines: ['i25'], drive: 'FWD or AWD', interior: 'Leather', features: ['Leather seats', 'Heated front seats', 'Bose audio', 'Memory driver seat'] },
        { name: 'Platinum', engines: ['i25', 'vc'], drive: 'FWD or AWD', interior: 'Leather', features: ['Leather seats', 'Around-view monitor', 'Navigation', 'Power moonroof'] }
      ]
    },
    // ---------------- JEEP ----------------
    {
      make: 'Jeep', model: 'Wrangler', aliases: ['wrangler', 'wrangler unlimited'], years: [2018, 2024],
      body: 'SUV', doors: 4, seats: 5,
      engines: {
        v6: E('3.6L Pentastar V6', { cyl: 6, disp: 3.6, hp: 285, fuel: 'Gasoline', power: 'Gas', trans: '8-speed automatic (6MT avail.)', tags: ['3.6', 'v6', 'pentastar', '6cyl'] }),
        t20: E('2.0L Turbo I4', { cyl: 4, disp: 2.0, hp: 270, fuel: 'Gasoline', power: 'Gas', trans: '8-speed automatic', tags: ['2.0', 'turbo', 'i4'] }),
        xe: E('2.0L Turbo I4 Plug-in Hybrid (4xe)', { cyl: 4, disp: 2.0, hp: 375, fuel: 'Plug-in Hybrid', power: 'Plug-in Hybrid', trans: '8-speed automatic', tags: ['4xe', 'plug-in', 'phev', 'hybrid'] }),
        v8: E('6.4L HEMI V8 (392)', { cyl: 8, disp: 6.4, hp: 470, fuel: 'Gasoline', power: 'Gas', trans: '8-speed automatic', tags: ['6.4', '392', 'hemi', 'v8', '8cyl'] })
      },
      trims: [
        { name: 'Sport', engines: ['v6', 't20'], drive: '4x4', interior: 'Cloth', features: ['Removable doors & top', 'Command-Trac 4x4', 'Apple CarPlay / Android Auto'] },
        { name: 'Sport S', engines: ['v6', 't20'], drive: '4x4', interior: 'Cloth', features: ['Alloy wheels', 'Power windows & locks', 'Removable top'] },
        { name: 'Willys', engines: ['v6', 't20', 'xe'], drive: '4x4', interior: 'Cloth', features: ['Rock rails', 'Mud-terrain tires', 'Limited-slip rear axle'] },
        { name: 'Sahara', engines: ['v6', 't20', 'xe'], drive: '4x4', interior: 'Cloth/leather (avail.)', features: ['Selec-Trac full-time 4x4', 'Body-color fenders', 'Uconnect touchscreen'] },
        { name: 'Rubicon', engines: ['v6', 't20', 'xe'], drive: '4x4', interior: 'Cloth/leather (avail.)', features: ['Rock-Trac 4x4', 'Front & rear locking differentials', 'Electronic sway-bar disconnect'] },
        { name: 'Rubicon 392', engines: ['v8'], drive: '4x4', interior: 'Leather', features: ['470 hp HEMI V8', 'Locking differentials', 'Hydro-guide air intake'] }
      ]
    },
    // ---------------- TESLA ----------------
    {
      make: 'Tesla', model: 'Model 3', aliases: ['model 3', 'model3'], years: [2021, 2023],
      body: 'Sedan', doors: 4, seats: 5,
      engines: {
        rwd: E('Single motor electric', { cyl: 0, disp: 0, hp: 271, fuel: 'Electric', power: 'Electric', trans: 'Single-speed automatic', tags: ['electric', 'ev', 'rwd', 'standard range'] }),
        lr: E('Dual motor electric', { cyl: 0, disp: 0, hp: 346, fuel: 'Electric', power: 'Electric', trans: 'Single-speed automatic', tags: ['electric', 'ev', 'awd', 'dual motor', 'long range'] }),
        perf: E('Dual motor electric (Performance)', { cyl: 0, disp: 0, hp: 455, fuel: 'Electric', power: 'Electric', trans: 'Single-speed automatic', tags: ['electric', 'ev', 'performance'] })
      },
      trims: [
        { name: 'Standard Range Plus / RWD', engines: ['rwd'], drive: 'RWD', interior: 'Synthetic (vegan) leather', features: ['Autopilot', '15" touchscreen', 'Heated front seats', 'Glass roof'] },
        { name: 'Long Range', engines: ['lr'], drive: 'AWD', interior: 'Synthetic (vegan) leather', features: ['Autopilot', 'Dual motor AWD', 'Heated front & rear seats', 'Premium audio'] },
        { name: 'Performance', engines: ['perf'], drive: 'AWD', interior: 'Synthetic (vegan) leather', features: ['0-60 in about 3.1s', '20" wheels', 'Performance brakes', 'Track mode'] }
      ]
    }
  ];

  const api = { SPECS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DL_SPECS = api;
})(typeof window !== 'undefined' ? window : globalThis);
