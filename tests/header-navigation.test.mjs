import test from 'node:test';
import assert from 'node:assert/strict';
import { parentWorkspaceLocation } from '../src/components/layout/headerNavigation.ts';

test('root tabs retain menu behavior, including the default settings redirect target', () => {
  for (const path of ['/dashboard', '/dashboard/automation', '/dashboard/booking', '/dashboard/settings/profile', '/admin/templates', '/super-admin/settings']) {
    assert.equal(parentWorkspaceLocation(path), null, path);
  }
});

test('direct links to nested records and editors have valid module parents', () => {
  const cases = [
    ['/dashboard/booking/appointments/appointment-1/edit', '/dashboard/booking'],
    ['/dashboard/contacts/contact-1', '/dashboard/contacts'],
    ['/dashboard/products-payments/products/product-1/edit', '/dashboard/products-payments'],
    ['/admin/templates/template-1/edit', '/admin/templates'],
    ['/super-admin/clients/admin-1/sub-users', '/super-admin/clients'],
    ['/super-admin/dashboard-management/template-1/edit', '/super-admin/dashboard-management'],
    ['/dashboard/settings/team/member-1', '/dashboard/settings/team'],
  ];
  for (const [path, parent] of cases) assert.equal(parentWorkspaceLocation(path), parent);
});

test('Finance details return to the originating tab', () => {
  assert.equal(parentWorkspaceLocation('/dashboard/finance', '?tab=transactions&entry=42'), '/dashboard/finance?tab=transactions');
  assert.equal(parentWorkspaceLocation('/dashboard/finance', '?tab=team&member=alex&entry=4'), '/dashboard/finance?tab=team&member=alex');
  assert.equal(parentWorkspaceLocation('/dashboard/finance', '?tab=team&member=alex'), '/dashboard/finance?tab=team');
  assert.equal(parentWorkspaceLocation('/dashboard/finance', '?tab=reports'), null);
});

test('discount editors return to the discount list rather than an unmatched URL', () => {
  assert.equal(parentWorkspaceLocation('/dashboard/products-payments/discounts/new'), '/dashboard/products-payments?tab=discounts');
  assert.equal(parentWorkspaceLocation('/dashboard/products-payments/discounts/discount-1/edit'), '/dashboard/products-payments?tab=discounts');
});

test('automation editor back preserves the tab and removes only editor selection', () => {
  assert.equal(parentWorkspaceLocation('/dashboard/automation', '?tab=flows&flow=flow-1&source=campaign'), '/dashboard/automation?tab=flows&source=campaign');
  assert.equal(parentWorkspaceLocation('/dashboard/automation', '?tab=flows&draft=new'), '/dashboard/automation?tab=flows');
});

test('nested Super Admin controls return to their base tab', () => {
  assert.equal(parentWorkspaceLocation('/super-admin/settings', '?section=landing-page'), '/super-admin/settings');
  assert.equal(parentWorkspaceLocation('/super-admin/settings', '?section=launch-brand&tab=business-discovery'), '/super-admin/settings');
  assert.equal(parentWorkspaceLocation('/super-admin/dashboard-management', '?library=landing'), '/super-admin/dashboard-management');
  assert.equal(parentWorkspaceLocation('/super-admin/dashboard-management', '?library=client'), null);
});

test('parent resolution does not handle public routes or arbitrary tab queries', () => {
  assert.equal(parentWorkspaceLocation('/login'), null);
  assert.equal(parentWorkspaceLocation('/dashboard/booking', '?tab=availability'), null);
});

test('content and ads pages return to the marketing hub', () => {
  assert.equal(parentWorkspaceLocation('/dashboard/content', '?tab=posts'), '/dashboard/marketing');
  assert.equal(parentWorkspaceLocation('/dashboard/ads'), '/dashboard/marketing');
  assert.equal(parentWorkspaceLocation('/dashboard/ads', '?tab=rules'), '/dashboard/marketing');
  assert.equal(parentWorkspaceLocation('/dashboard/marketing'), null);
});
