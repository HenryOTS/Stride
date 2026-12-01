// Both the planner and the library use these records. Keep names used by saved routines.
function exercise(name, group, muscles, equipment, steps, mistakes) {
  return { name, group, muscles, equipment, steps, mistakes };
}

const exerciseCollection = [
  exercise("Bench press", "Chest", "Chest, triceps, front shoulders", "Barbell and flat bench", [
    "Lie on the bench with feet planted and hands slightly wider than shoulders.",
    "Lower the bar to your lower chest with control, then press it back up.",
    "Use a spotter or set the rack safeties before lifting."
  ], ["Bouncing the bar off your chest", "Lifting your hips off the bench"]),
  exercise("Push-up", "Chest", "Chest, triceps, front shoulders", "Bodyweight (no equipment)", [
    "Place hands just wider than shoulders and extend your legs behind you.",
    "Keep your body in a straight line as you lower your chest, then push back up."
  ], ["Letting your hips sag", "Flaring your elbows straight out"]),
  exercise("Incline dumbbell press", "Chest", "Upper chest, front shoulders, triceps", "Dumbbells and incline bench", [
    "Set the bench to a slight incline and hold dumbbells beside your upper chest.",
    "Press the weights above your chest, then lower them slowly."
  ], ["Setting the bench almost upright", "Banging the dumbbells together"]),
  exercise("Cable chest fly", "Chest", "Chest", "Cable machine and handles", [
    "Set the pulleys near chest height and step forward with one foot.",
    "With a slight elbow bend, bring the handles together in front of your chest.",
    "Return slowly until your upper arms line up roughly with your torso."
  ], ["Turning the movement into a press", "Letting your arms pull far behind you"]),
  exercise("Machine chest press", "Chest", "Chest, triceps, front shoulders", "Chest press machine", [
    "Adjust the seat so the handles line up with the middle of your chest.",
    "Press forward while keeping your back on the pad, then return slowly."
  ], ["Shrugging your shoulders", "Letting the weight stack slam"]),

  exercise("Lat pulldown", "Back", "Lats, upper back, biceps", "Lat pulldown machine and bar", [
    "Secure your thighs under the pad, grip the bar, and sit tall.",
    "Pull your elbows down until the bar nears your upper chest, then return slowly."
  ], ["Pulling behind your neck", "Leaning back to swing the weight"]),
  exercise("Dumbbell row", "Back", "Lats, upper back, biceps", "Dumbbell and flat bench", [
    "Support yourself with one hand on the bench and hold the dumbbell in the other.",
    "Pull your elbow toward your hip without twisting, then lower the dumbbell."
  ], ["Rotating your torso", "Jerking the dumbbell upward"]),
  exercise("Seated cable row", "Back", "Upper back, lats, biceps", "Cable row machine and handle", [
    "Sit tall with feet braced and knees slightly bent.",
    "Pull the handle toward your lower ribs, then slowly straighten your arms."
  ], ["Rocking your torso back and forth", "Shrugging as you pull"]),
  exercise("Assisted pull-up", "Back", "Lats, upper back, biceps", "Assisted pull-up machine", [
    "Set enough assistance to move smoothly and grip the overhead handles.",
    "Pull your elbows down until your chin nears the handles, then lower slowly."
  ], ["Kicking to get higher", "Rushing the lowering phase"]),
  exercise("Chest-supported row", "Back", "Upper back, lats, rear shoulders", "Dumbbells and incline bench", [
    "Lie chest-down on an incline bench and let the dumbbells hang under your shoulders.",
    "Pull your elbows back, pause, then lower the weights without leaving the pad."
  ], ["Lifting your chest off the bench", "Leading with a shrug"]),

  exercise("Shoulder press", "Shoulders", "Front and side shoulders, triceps", "Dumbbells and upright bench", [
    "Sit tall with the dumbbells just above your shoulders.",
    "Press overhead without leaning back, then lower to shoulder height."
  ], ["Arching your lower back", "Pressing the dumbbells far in front of you"]),
  exercise("Lateral raise", "Shoulders", "Side shoulders", "Dumbbells", [
    "Stand with light dumbbells at your sides and elbows slightly bent.",
    "Lift your arms out to about shoulder height, then lower slowly."
  ], ["Swinging your torso", "Shrugging the weights up"]),
  exercise("Rear delt fly", "Shoulders", "Rear shoulders, upper back", "Dumbbells and incline bench", [
    "Lie chest-down on an incline bench with light dumbbells hanging below you.",
    "Raise your arms out to the sides with soft elbows, then lower slowly."
  ], ["Jerking the weights upward", "Bending the elbows into a row"]),
  exercise("Face pull", "Shoulders", "Rear shoulders, upper back", "Cable machine and rope", [
    "Set the pulley near eye level and hold both ends of the rope.",
    "Pull the ends toward either side of your face, then extend your arms slowly."
  ], ["Leaning back to move the rope", "Using a load that pulls you off balance"]),
  exercise("Machine shoulder press", "Shoulders", "Front and side shoulders, triceps", "Shoulder press machine", [
    "Adjust the seat so the handles start around shoulder height.",
    "Press up with your back supported, then lower the handles with control."
  ], ["Lifting your lower back off the pad", "Letting the weight stack slam"]),

  exercise("Dumbbell curl", "Arms", "Biceps", "Dumbbells", [
    "Stand tall with palms forward and upper arms at your sides.",
    "Bend your elbows to curl the dumbbells, then lower them slowly."
  ], ["Swinging your hips", "Letting your elbows drift forward"]),
  exercise("Triceps pushdown", "Arms", "Triceps", "Cable machine and rope", [
    "Set the pulley high and hold the rope with elbows tucked at your sides.",
    "Straighten your elbows to press the rope down, then return slowly."
  ], ["Moving your upper arms forward and back", "Leaning on the rope"]),
  exercise("Hammer curl", "Arms", "Biceps, forearms", "Dumbbells", [
    "Hold dumbbells at your sides with palms facing each other.",
    "Curl without rotating your hands, then lower with control."
  ], ["Bending your wrists", "Swinging the weights up"]),
  exercise("Cable biceps curl", "Arms", "Biceps", "Cable machine and straight bar", [
    "Set the pulley low and hold the bar with palms facing up.",
    "Curl the bar while keeping elbows near your sides, then lower slowly."
  ], ["Leaning back to lift the bar", "Letting the cable snap back"]),
  exercise("Overhead triceps extension", "Arms", "Triceps", "Dumbbell", [
    "Hold one light dumbbell overhead with both hands and stand tall.",
    "Bend your elbows to lower it behind your head, then straighten your arms."
  ], ["Arching your lower back", "Forcing a deeper bend than you can control"]),

  exercise("Goblet squat", "Legs", "Quadriceps, glutes", "Dumbbell or kettlebell", [
    "Hold the weight close to your chest with feet about shoulder-width apart.",
    "Bend hips and knees while keeping your feet planted, then stand tall."
  ], ["Lifting your heels", "Letting your knees collapse inward"]),
  exercise("Leg press", "Legs", "Quadriceps, glutes", "Leg press machine", [
    "Sit with your back supported and place both feet flat on the platform.",
    "Release the safeties, lower as far as you can without your hips lifting, then press up.",
    "Re-engage the safeties before getting out."
  ], ["Letting your lower back round off the pad", "Snapping your knees straight"]),
  exercise("Dumbbell Romanian deadlift", "Legs", "Hamstrings, glutes", "Dumbbells", [
    "Hold dumbbells in front of your thighs with knees slightly bent.",
    "Push hips back and lower the weights close to your legs until you feel your hamstrings stretch.",
    "Stand by driving your hips forward."
  ], ["Rounding your back", "Turning the hip hinge into a squat"]),
  exercise("Seated leg curl", "Legs", "Hamstrings", "Seated leg curl machine", [
    "Adjust the seat so your knees line up with the machine pivot and set the pads snugly.",
    "Pull your heels down and back, then straighten your legs slowly."
  ], ["Lifting your hips off the seat", "Rushing the return"]),
  exercise("Standing calf raise", "Legs", "Calves", "Bodyweight (optional wall for balance)", [
    "Stand with feet hip-width apart and use a wall for balance if needed.",
    "Rise onto the balls of your feet, pause, then lower your heels slowly."
  ], ["Bouncing through the reps", "Rolling onto the outside edges of your feet"]),

  exercise("Plank", "Core", "Abdominals", "Exercise mat", [
    "Place elbows under shoulders and extend your legs behind you.",
    "Hold a straight line from head to heels and keep breathing."
  ], ["Letting your hips sag or rise", "Holding your breath"]),
  exercise("Dead bug", "Core", "Abdominals", "Exercise mat", [
    "Lie on your back with arms up, hips and knees bent, and your lower back steady.",
    "Lower one arm and the opposite leg as far as you can control, then return and switch."
  ], ["Arching your lower back", "Moving both sides too quickly"]),
  exercise("Bird dog", "Core", "Abdominals, lower back, glutes", "Exercise mat", [
    "Start on hands and knees with hands under shoulders and knees under hips.",
    "Reach one arm and the opposite leg out, pause, then return and switch."
  ], ["Rotating your hips", "Lifting your leg so high that your back arches"]),
  exercise("Cable crunch", "Core", "Abdominals", "Cable machine and rope", [
    "Kneel facing a high pulley and hold the rope near either side of your head.",
    "Curl your ribs toward your hips, then return to the starting position slowly."
  ], ["Pulling the rope down with your arms", "Sitting back toward your heels"]),
  exercise("Pallof press", "Core", "Abdominals, obliques", "Cable machine and handle", [
    "Stand sideways to a chest-height pulley and hold the handle at your chest.",
    "Press straight out while keeping your torso facing forward, then bring it back. Switch sides."
  ], ["Letting the cable twist your torso", "Using a load you cannot hold steady"])
];

const exerciseGroups = [...new Set(exerciseCollection.map(entry => entry.group))];
