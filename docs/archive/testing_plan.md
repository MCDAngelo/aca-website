# ACA Archive Manual Testing Plan

## Core Functionality Testing

### Navigation Testing

- [ ] Navigate to all main pages: Home, Books, Years, Login/Logout
- [ ] Test responsive navigation (desktop, tablet, mobile)
- [ ] Verify navigation highlights current page
- [ ] Test login/logout buttons in navbar
- [ ] Verify admin link appears only for admin users

### Authentication Testing

- [ ] Test login with Google OAuth
- [ ] Verify user information displays correctly after login
- [ ] Test logout functionality
- [ ] Verify protected routes redirect non-authenticated users
- [ ] Verify admin routes redirect non-admin users

### Book Browsing

- [ ] Verify books display correctly on Books page
- [ ] Test book card UI components
- [ ] Verify book details page displays all information
- [ ] Test "View details" link on book cards
- [ ] Test pagination/infinite scrolling (if implemented)

### Year Browsing

- [ ] Verify years display correctly on Years page
- [ ] Test year card UI components
- [ ] Verify active year indicator displays correctly
- [ ] Test year detail page to ensure recommendations show properly
- [ ] Verify grouping by family member works correctly

### Search and Filtering

- [ ] Test book search functionality
- [ ] Verify search results update in real time
- [ ] Test filtering by year
- [ ] Test search with no results scenario
- [ ] Test clearing search input

### Admin Functionality

- [ ] Test admin dashboard loading
- [ ] Verify all admin sections display correct counts
- [ ] Test book addition form
- [ ] Test Google Books API integration for book search
- [ ] Test year creation form
- [ ] Test recommendation creation form
- [ ] Test editing existing records
- [ ] Test deletion functionality

## Edge Case Testing

- [ ] Test with empty database
- [ ] Test with very large number of records
- [ ] Test with slow network connection
- [ ] Test with no network connection
- [ ] Test with various screen sizes and devices

## Browser Compatibility

Test with the following browsers:
- [ ] Chrome
- [ ] Firefox
- [ ] Safari
- [ ] Edge

## Performance Testing

- [ ] Verify initial load time is reasonable
- [ ] Test navigation between pages
- [ ] Verify Google Books API calls are debounced properly
- [ ] Test with React DevTools performance profiler
- [ ] Check for unnecessary re-renders

## Security Testing

- [ ] Verify authentication persists correctly in localStorage/cookies
- [ ] Test row-level security policies in Supabase
- [ ] Verify admin-only functions cannot be accessed by regular users
- [ ] Check for exposed API keys or sensitive data
- [ ] Test form validation and input sanitization

## Bug Reporting Template

When reporting bugs, include:

1. **Description**: Brief description of the issue
2. **Steps to Reproduce**: Detailed steps to reproduce the issue
3. **Expected Behavior**: What should happen
4. **Actual Behavior**: What happened instead
5. **Screenshots**: If applicable
6. **Environment**: Browser, OS, device
7. **Additional Context**: Any other relevant information 