/* ATS Academy — Student Course Library
 * Uses the existing authenticated Supabase client and RLS.
 * Reads only ats_courses, ats_course_modules and ats_lessons.
 * Does not query assessment tables, questions, or answer keys.
 */
const atsCourseLibrary = {
  courses: [], modules: [], lessons: [],
  selectedCourse: null, selectedLesson: null
};

function atsCourseText(row, keys, fallback = '') {
  for (const key of keys) {
    if (row && row[key] !== undefined && row[key] !== null && String(row[key]).trim() !== '') {
      return String(row[key]);
    }
  }
  return fallback;
}

function atsCourseSort(rows) {
  return [...(rows || [])].sort((a, b) =>
    Number(a.sort_order ?? a.position ?? a.order_index ?? 0) -
    Number(b.sort_order ?? b.position ?? b.order_index ?? 0)
  );
}

function atsCourseSafeUrl(value) {
  try {
    const url = new URL(String(value || ''), location.href);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
  } catch (_) {
    return '';
  }
}

function renderCourseLibrary() {
  return `
    <div class="page-head">
      <div>
        <div class="breadcrumb">Workspace / <strong>Course Library</strong></div>
        <h1>Course Library</h1>
        <p>Explore structured lessons and learning resources published by ATS Training Center.</p>
      </div>
      <button class="btn secondary" onclick="loadAtsCourseLibrary()">↻ Refresh</button>
    </div>
    <div id="atsCourseLibraryContent">
      <section class="panel"><p class="muted">Loading published courses…</p></section>
    </div>`;
}

async function loadAtsCourseLibrary() {
  const host = document.getElementById('atsCourseLibraryContent');
  if (!host || !state.user || !state.supabase) return;

  host.innerHTML = '<section class="panel"><p class="muted">Loading published courses…</p></section>';

  try {
    // Published courses only. Supabase RLS remains the security boundary.
    const { data: courses, error: courseError } = await state.supabase
      .from('ats_courses')
      .select('*')
      .eq('is_published', true);

    if (courseError) throw courseError;
    atsCourseLibrary.courses = (courses || []).filter(course => course.is_published === true);

    if (!atsCourseLibrary.courses.length) {
      atsCourseLibrary.modules = [];
      atsCourseLibrary.lessons = [];
      host.innerHTML = `
        <section class="panel">
          <div class="empty-state">
            <h3>No published courses yet</h3>
            <p class="muted">New courses will appear here when your instructor publishes them.</p>
          </div>
        </section>`;
      return;
    }

    const courseIds = atsCourseLibrary.courses.map(course => course.id).filter(Boolean);
    const { data: modules, error: moduleError } = await state.supabase
      .from('ats_course_modules')
      .select('*')
      .in('course_id', courseIds);

    if (moduleError) throw moduleError;

    // If a module has an is_published field, hide it when false.
    atsCourseLibrary.modules = atsCourseSort((modules || []).filter(module =>
      courseIds.includes(module.course_id) && module.is_published !== false
    ));

    const moduleIds = atsCourseLibrary.modules.map(module => module.id).filter(Boolean);

    if (moduleIds.length) {
      // Fail closed: if the published filter cannot be applied, show an error,
      // rather than falling back to exposing unpublished lesson rows.
      const { data: lessons, error: lessonError } = await state.supabase
        .from('ats_lessons')
        .select('*')
        .in('module_id', moduleIds)
        .eq('is_published', true);

      if (lessonError) throw lessonError;
      atsCourseLibrary.lessons = atsCourseSort((lessons || []).filter(lesson =>
        lesson.is_published === true && moduleIds.includes(lesson.module_id)
      ));
    } else {
      atsCourseLibrary.lessons = [];
    }

    renderAtsCourseLibraryContent();
  } catch (error) {
    console.error('ATS Course Library load failed:', error);
    host.innerHTML = `
      <section class="panel">
        <h3>Course Library unavailable</h3>
        <p class="muted">Published course data could not be loaded. Please contact your instructor.
        Your account and assessment data have not been changed.</p>
        <p class="muted tiny">${escapeHtml(error.message || 'Database request failed')}</p>
        <button class="btn secondary" onclick="loadAtsCourseLibrary()">Try again</button>
      </section>`;
  }
}

function renderAtsCourseLibraryContent() {
  const host = document.getElementById('atsCourseLibraryContent');
  if (!host) return;

  if (atsCourseLibrary.selectedLesson) {
    renderAtsCourseLesson(atsCourseLibrary.selectedLesson);
    return;
  }

  const selectedCourse = atsCourseLibrary.courses.find(course =>
    course.id === atsCourseLibrary.selectedCourse
  );

  if (selectedCourse) {
    renderAtsCourseDetail(selectedCourse);
    return;
  }

  host.innerHTML = `
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(245px,1fr));gap:16px">
      ${atsCourseLibrary.courses.map(course => {
        const modules = atsCourseLibrary.modules.filter(module => module.course_id === course.id);
        const lessonCount = atsCourseLibrary.lessons.filter(lesson =>
          modules.some(module => module.id === lesson.module_id)
        ).length;
        return `
          <button class="panel" style="text-align:left;cursor:pointer;color:inherit;width:100%"
            onclick="openAtsCourse('${escapeHtml(course.id)}')">
            <div class="eyebrow">ATS COURSE · ${escapeHtml(atsCourseText(course, ['level'], 'Course'))}</div>
            <h3 style="margin:12px 0 8px">${escapeHtml(atsCourseText(course, ['title','name','course_name'], 'Untitled course'))}</h3>
            <p class="muted">${escapeHtml(atsCourseText(course, ['description','summary'], 'Explore this course and its published lessons.'))}</p>
            <div class="feature-row" style="margin-top:16px">
              <span class="pill">${modules.length} modules</span>
              <span class="pill">${lessonCount} lessons</span>
            </div>
            <div style="margin-top:16px;color:var(--cyan);font-weight:800;font-size:11px">Explore course →</div>
          </button>`;
      }).join('')}
    </div>`;
}

function openAtsCourse(id) {
  atsCourseLibrary.selectedCourse = id;
  atsCourseLibrary.selectedLesson = null;
  renderAtsCourseLibraryContent();
}

function backAtsCourses() {
  atsCourseLibrary.selectedCourse = null;
  atsCourseLibrary.selectedLesson = null;
  renderAtsCourseLibraryContent();
}

function renderAtsCourseDetail(course) {
  const host = document.getElementById('atsCourseLibraryContent');
  const modules = atsCourseLibrary.modules.filter(module => module.course_id === course.id);

  let html = `
    <button class="btn ghost" onclick="backAtsCourses()">← All courses</button>
    <div class="page-head" style="margin-top:18px">
      <div>
        <div class="eyebrow">${escapeHtml(atsCourseText(course, ['level'], 'ATS Course'))}</div>
        <h2>${escapeHtml(atsCourseText(course, ['title','name','course_name'], 'Course'))}</h2>
        <p>${escapeHtml(atsCourseText(course, ['description','summary'], ''))}</p>
      </div>
    </div>`;

  if (!modules.length) {
    html += '<section class="panel"><p class="muted">No published modules are available in this course yet.</p></section>';
  }

  modules.forEach((module, index) => {
    const lessons = atsCourseLibrary.lessons.filter(lesson => lesson.module_id === module.id);
    html += `
      <section class="panel" style="margin:12px 0">
        <div class="panel-head">
          <div>
            <div class="eyebrow">MODULE ${index + 1}</div>
            <h3>${escapeHtml(atsCourseText(module, ['title','name','module_name'], 'Module'))}</h3>
            <p>${escapeHtml(atsCourseText(module, ['description','summary'], ''))}</p>
          </div>
          <span class="pill">${lessons.length} lessons</span>
        </div>`;

    if (!lessons.length) {
      html += '<p class="muted tiny">No published lessons in this module yet.</p>';
    }

    lessons.forEach((lesson, lessonIndex) => {
      html += `
        <button class="nav-item"
          style="width:100%;color:var(--text);background:var(--panel-2);margin:6px 0;padding:13px;text-align:left"
          onclick="openAtsLesson('${escapeHtml(lesson.id)}')">
          <span style="color:var(--cyan);font-weight:800;margin-right:8px">${lessonIndex + 1}.</span>
          ${escapeHtml(atsCourseText(lesson, ['title','name','lesson_title'], 'Lesson'))}
          <span style="margin-left:auto;color:var(--muted)">Open →</span>
        </button>`;
    });

    html += '</section>';
  });

  host.innerHTML = html;
}

function openAtsLesson(id) {
  const lesson = atsCourseLibrary.lessons.find(item =>
    item.id === id && item.is_published === true
  );
  if (!lesson) return;
  atsCourseLibrary.selectedLesson = lesson;
  renderAtsCourseLibraryContent();
}

function renderAtsCourseLesson(lesson) {
  const host = document.getElementById('atsCourseLibraryContent');
  const module = atsCourseLibrary.modules.find(item => item.id === lesson.module_id);
  const course = atsCourseLibrary.courses.find(item => item.id === module?.course_id);
  const title = atsCourseText(lesson, ['title','name','lesson_title'], 'Lesson');
  const body = atsCourseText(lesson,
    ['content','body','content_html','lesson_content','description'], '');
  const video = atsCourseSafeUrl(atsCourseText(lesson,
    ['video_url','video_link','youtube_url'], ''));

  let html = `
    <button class="btn ghost"
      onclick="atsCourseLibrary.selectedLesson=null;renderAtsCourseLibraryContent()">
      ← Back to lessons
    </button>
    <section class="panel" style="margin-top:16px">
      <div class="breadcrumb">
        ${escapeHtml(atsCourseText(course || {}, ['title','name'], 'Course'))} /
        ${escapeHtml(atsCourseText(module || {}, ['title','name'], 'Module'))}
      </div>
      <h2 style="margin:12px 0">${escapeHtml(title)}</h2>`;

  if (video) {
    html += `<p><a href="${escapeHtml(video)}" target="_blank" rel="noopener noreferrer"
      class="btn secondary">Open lesson video ↗</a></p>`;
  }

  html += `
      <div style="white-space:pre-wrap;line-height:1.8;color:var(--text);margin-top:18px">
        ${escapeHtml(body || 'Lesson material will be added by your instructor.')}
      </div>
    </section>`;

  host.innerHTML = html;
}
