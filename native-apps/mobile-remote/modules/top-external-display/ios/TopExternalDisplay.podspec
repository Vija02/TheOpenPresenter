Pod::Spec.new do |s|
  s.name           = 'TopExternalDisplay'
  s.version        = '0.1.0'
  s.summary        = 'Shows the presentation on a TV connected by AirPlay or a cable'
  s.license        = 'AGPL-3.0'
  s.author         = 'vija02'
  s.homepage       = 'https://github.com/Vija02/TheOpenPresenter'
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/Vija02/TheOpenPresenter.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = "*.swift"
  s.frameworks = 'WebKit', 'AVFoundation'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
