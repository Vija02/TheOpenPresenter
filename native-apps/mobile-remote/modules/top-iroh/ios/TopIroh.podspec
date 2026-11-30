Pod::Spec.new do |s|
  s.name           = 'TopIroh'
  s.version        = '0.1.0'
  s.summary        = 'Joining Studio hosts over iroh'
  s.license        = 'AGPL-3.0'
  s.author         = 'vija02'
  s.homepage       = 'https://github.com/Vija02/TheOpenPresenter'
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/Vija02/TheOpenPresenter.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = "*.{h,swift}"
  # Built from ../rust by ../scripts/build-ios.sh (EAS runs it after npm install)
  s.vendored_frameworks = 'TopIrohFFI.xcframework'
  s.frameworks = 'Security', 'SystemConfiguration'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
