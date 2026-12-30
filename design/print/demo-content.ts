/** Review-only content. Never imported by application routes or seed scripts for a hosted database. */
export const demoCampuses = {
  kivara: {
    label:"Kivara University", campus:"Ridge Campus", venue:"Main Auditorium",
    notices:[
      {title:"Welcome week timetable is out",body:"Find your orientation session, campus tour and first student society meeting in the welcome week schedule.",office:"Student Affairs"},
      {title:"Library opens longer during revision",body:"The central library will remain open until 9 pm on weekdays, with extra quiet study areas available.",office:"University Library"},
      {title:"Join the student mentorship programme",body:"First-year students can meet peer mentors at the student centre this Friday.",office:"Student Guild"},
    ],
    events:[
      {title:"Cultural Night",venue:"Main Auditorium",category:"culture",description:"An evening of live music, dance and student society performances. Meet the student guild at the Main Auditorium.",media:"kivara-cultural-night"},
      {title:"Interfaculty Debate",venue:"Guild Hall",category:"clubs",description:"Watch teams from across campus debate topical issues, with an open floor for questions.",media:"kivara-debate"},
      {title:"Campus Talent Showcase",venue:"Main Auditorium",category:"pageants",description:"Celebrate student talent, creativity and style at our welcoming stage showcase.",media:"kivara-pageant"},
      {title:"Campus Photography Walk",venue:"Ridge Campus gardens",category:"other",description:"Explore campus architecture and practical phone photography with the photography society."},
    ],
    opportunities:[
      {title:"Product Design Internship",provider:"Ridgeworks Studio",type:"internship"},
      {title:"Digital Innovation Challenge",provider:"Acacia Labs",type:"hackathon"},
      {title:"Student Peer Mentor",provider:"Kivara Student Affairs",type:"campus_role"},
    ],
  },
  maruvo: {
    label:"Maruvo University", campus:"Lake Campus", venue:"Lakeside Commons",
    notices:[
      {title:"Semester welcome briefings",body:"New students can attend an introduction to academic services and student societies in Lakeside Commons.",office:"Student Affairs"},
      {title:"Innovation lab workshop bookings",body:"Reserve your place in the introductory robotics and design workshop series.",office:"Innovation Centre"},
      {title:"Community volunteering sign-ups",body:"The student volunteer network is recruiting helpers for its neighbourhood clean-up and tree planting day.",office:"Student Guild"},
    ],
    events:[
      {title:"Freshers’ Welcome Week",venue:"Lakeside Commons",category:"culture",description:"Discover campus services, clubs and peer mentoring in a series of student-led introductions."},
      {title:"Career & Internship Fair",venue:"Innovation Centre",category:"careers",description:"Meet student careers advisers and explore simulated employer stands and application workshops.",media:"maruvo-career-fair"},
      {title:"Open Mic Evening",venue:"Lake Campus terrace",category:"music",description:"Join an evening of original poetry, acoustic music and student performances.",media:"maruvo-open-mic"},
      {title:"Interhall Football Final",venue:"Lake Campus pitch",category:"sports",description:"Support your hall in the season-ending friendly final. Bring your student friends to the touchline.",media:"maruvo-football"},
    ],
    opportunities:[
      {title:"Software Engineering Internship",provider:"Harborline Systems",type:"internship"},
      {title:"Community Research Fellowship",provider:"Meridian Research Trust",type:"fellowship"},
      {title:"Campus Media Volunteer",provider:"Maruvo Media Society",type:"volunteering"},
    ],
  },
} as const;
