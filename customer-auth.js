'use strict';

function customerAuth(mode) {
  const register = mode === 'signup', recovery = mode === 'update', reset = mode === 'reset';
  const title = { signup: 'Create a renter account', reset: 'Reset your password', update: 'Choose a new password', signin: 'Renter sign in' }[mode];
  open(title, `<form id="customer-auth">
    ${register ? '<div class="fields"><label>First name<input name="first" required maxlength="80" autocomplete="given-name"></label><label>Last name<input name="last" required maxlength="80" autocomplete="family-name"></label><label>Date of birth<input name="dob" type="date" required autocomplete="bday"></label><label>Phone number<input name="phone" type="tel" minlength="7" maxlength="35" required autocomplete="tel"></label></div>' : ''}
    ${recovery ? '' : '<label>Email<input name="email" type="email" autocomplete="email" required></label>'}
    ${reset ? '' : `<label>Password<input name="password" type="password" autocomplete="${register || recovery ? 'new-password' : 'current-password'}" ${register || recovery ? 'minlength="8"' : ''} required></label>`}
    <button class="button">${register ? 'Create account' : reset ? 'Send reset email' : recovery ? 'Save password' : 'Sign in'}</button>
    ${recovery ? '' : '<button class="plain" type="button" data-customer-auth="signin">Sign in</button> <button class="plain" type="button" data-customer-auth="signup">Create an account</button> <button class="plain" type="button" data-customer-auth="reset">Forgot password</button>'}
  </form>`);
  get('customer-auth').onsubmit = async event => {
    event.preventDefault();
    await withRenterForm(event, async fields => {
      const email = fields.get('email')?.trim(), password = fields.get('password');
      const redirectTo = new URL('index.html', location.href).href;
      let result;
      if (register) {
        if (!eligible(fields.get('dob'))) throw new Error('Renters must be at least 21 years old.');
        result = await client.auth.signUp({ email, password, options: {
          emailRedirectTo: redirectTo,
          data: { first_name: fields.get('first').trim(), last_name: fields.get('last').trim(), date_of_birth: fields.get('dob'), phone: fields.get('phone').trim() }
        } });
      } else if (reset) {
        result = await client.auth.resetPasswordForEmail(email, { redirectTo });
      } else if (recovery) {
        result = await client.auth.updateUser({ password });
      } else {
        result = await client.auth.signInWithPassword({ email, password });
      }
      if (result.error) throw result.error;
      if (reset) return note('If an account exists, a password reset link will be sent.');
      if (register && !result.data.session) return note('Check your email to verify your account.');
      if (recovery) history.replaceState(null, '', location.pathname + location.search);
      const pending = sessionStorage.getItem('prestige-pending-vehicle');
      if (pending && shownVehicles.has(pending)) await reserveVehicle(pending);
      else await showLiveBookings();
    });
  };
}

document.addEventListener('click', event => {
  const mode = event.target.closest('[data-customer-auth]')?.dataset.customerAuth;
  if (mode) customerAuth(mode);
});

client.auth.onAuthStateChange(event => {
  if (event === 'PASSWORD_RECOVERY') setTimeout(() => customerAuth('update'), 0);
});
